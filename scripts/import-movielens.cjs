const fs = require('node:fs')
const neo4j = require('neo4j-driver')
const { openDriver } = require('./db-config.cjs')

const BATCH_SIZE = 1000

function readCSV(path, required) {
  const lines = fs.readFileSync(path, 'utf8')
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/)

  const headers = lines.shift().split(',')

  for (const column of required) {
    if (!headers.includes(column)) {
      throw new Error(`Missing column ${column}: ${path}`)
    }
  }

  return lines.filter(Boolean).map(line => {
    const values = line.split(',')

    if (values.length !== headers.length) {
      throw new Error(`Invalid numeric CSV row: ${path}`)
    }

    return Object.fromEntries(
      headers.map((header, i) => [header, values[i]])
    )
  })
}

function positiveInt(value) {
  const n = Number(value)

  if (!/^\d+$/.test(value) ||
      !Number.isSafeInteger(n) || n <= 0) {
    throw new Error(`Invalid identifier: ${value}`)
  }

  return n
}

function loadRatings(path) {
  const rows = readCSV(path, [
    'userId', 'movieId', 'rating', 'timestamp'
  ])

  const seen = new Set()

  return rows.map(row => {
    const userId = positiveInt(row.userId)
    const movieId = positiveInt(row.movieId)
    const rating = Number(row.rating)
    const timestamp = positiveInt(row.timestamp)
    const key = `${userId}:${movieId}`

    if (!Number.isFinite(rating) ||
        rating < 0.5 || rating > 5 ||
        !Number.isInteger(rating * 2)) {
      throw new Error(`Invalid rating: ${key}`)
    }

    if (seen.has(key)) {
      throw new Error(`Duplicate interaction: ${key}`)
    }

    seen.add(key)

    return { userId, movieId, rating, timestamp }
  })
}

function loadData() {
  const train = loadRatings('data/processed/train.csv')
  const test = loadRatings('data/processed/test.csv')

  const mapping = readCSV(
    'data/processed/validated_mapping.csv',
    ['movieId', 'tmdbId']
  )

  if (!train.length || !test.length || !mapping.length) {
    throw new Error('Input datasets must not be empty')
  }

  const movieMap = new Map()
  const tmdbIds = new Set()

  for (const row of mapping) {
    const movieId = positiveInt(row.movieId)
    const tmdbId = positiveInt(row.tmdbId)

    if (movieMap.has(movieId) || tmdbIds.has(tmdbId)) {
      throw new Error('Duplicate or ambiguous mapping')
    }

    movieMap.set(movieId, tmdbId)
    tmdbIds.add(tmdbId)
  }

  const testKeys = new Set(
    test.map(r => `${r.userId}:${r.movieId}`)
  )

  for (const row of train) {
    if (testKeys.has(`${row.userId}:${row.movieId}`)) {
      throw new Error('Train/test data leakage detected')
    }
  }

  const users = [...new Set(train.map(r => r.userId))]

  const ratings = train
    .filter(r => movieMap.has(r.movieId))
    .map(r => ({
      ...r,
      tmdbId: movieMap.get(r.movieId)
    }))

  const metadata = JSON.parse(
    fs.readFileSync(
      'data/processed/movie_metadata.json',
      'utf8'
    )
  )

  const movies = [...movieMap].map(([movieId, tmdbId]) => {
    const movie = metadata[movieId]

    if (!movie ||
        typeof movie.title !== 'string' ||
        !movie.title.trim() ||
        !Array.isArray(movie.genres) ||
        !movie.genres.every(g => typeof g === 'string' && g.trim())) {
      throw new Error(`Invalid or missing metadata: ${movieId}`)
    }

    return {
      movieId,
      tmdbId,
      title: movie.title,
      genres: movie.genres
    }
  })

  return {
    movies,
    users,
    ratings,
    test,
    summary: {
      mappedMovies: movies.length,
      trainingUsers: users.length,
      trainingRatings: train.length,
      testRatings: test.length,
      importableRatings: ratings.length,
      unmappedRatings: train.length - ratings.length,
      overlappingInteractions: 0
    }
  }
}

async function batch(tx, query, rows) {
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    await tx.run(query, {
      rows: rows.slice(i, i + BATCH_SIZE)
    })
  }
}

async function main() {
  const data = loadData()

  console.table(data.summary)

  if (!process.argv.includes('--apply-local')) {
    console.log('Dry run complete. No database changes.')
    return
  }

  const driver = openDriver()
  const session = driver.session()

  try {
    if (!/^bolt:\/\/(localhost|127\.0\.0\.1):\d+$/
      .test(process.env.NEO4J_URI || '')) {
      throw new Error('Only local database imports are allowed')
    }

    await driver.verifyConnectivity()

    await session.run(`
      CREATE CONSTRAINT movie_id_unique IF NOT EXISTS
      FOR (m:Movie) REQUIRE m.id IS UNIQUE
    `)

    await session.run(`
      CREATE CONSTRAINT movielens_user_id_unique IF NOT EXISTS
      FOR (u:MovieLensUser) REQUIRE u.userId IS UNIQUE
    `)

    await session.run(`
      CREATE CONSTRAINT movie_movielens_id_unique IF NOT EXISTS
      FOR (m:Movie) REQUIRE m.movielensId IS UNIQUE
    `)

    await session.executeWrite(async tx => {
      const expectedMovies = new Map(
        data.movies.map(m => [m.tmdbId, m.movieId])
      )

      const existingMovies = await tx.run(`
        MATCH (m:Movie)
        RETURN m.id AS tmdbId,
               m.movielensId AS movieId,
               m.developmentSeed AS developmentSeed
      `)

      for (const record of existingMovies.records) {
        const tmdbId = Number(record.get('tmdbId'))
        const movieId = record.get('movieId')
        const expectedId = expectedMovies.get(tmdbId)

        if (expectedId !== undefined &&
            record.get('developmentSeed') === true) {
          throw new Error(`Development seed collision: ${tmdbId}`)
        }

        if (movieId !== null &&
            Number(movieId) !== expectedId) {
          throw new Error(`Conflicting movie mapping: ${tmdbId}`)
        }
      }

      const expectedUsers = new Set(data.users)

      const existingUsers = await tx.run(`
        MATCH (u:MovieLensUser)
        RETURN u.userId AS userId,
               u:User AS websiteUser
      `)

      const foundUsers = new Set()

      for (const record of existingUsers.records) {
        const userId = Number(record.get('userId'))

        if (!expectedUsers.has(userId) ||
            foundUsers.has(userId) ||
            record.get('websiteUser')) {
          throw new Error(`Unexpected existing MovieLens user: ${userId}`)
        }

        foundUsers.add(userId)
      }

      const existing = await tx.run(`
        MATCH (u:MovieLensUser)-[r:RATED]->(m)
        RETURN u.userId AS userId,
               m.movielensId AS movieId,
               m.id AS tmdbId,
               m:Movie AS movieNode
      `)

      const expected = new Map(
        data.ratings.map(r => [
          `${r.userId}:${r.movieId}`, r
        ])
      )

      const found = new Set()

      for (const record of existing.records) {
        const key = `${record.get('userId')}:${record.get('movieId')}`
        const row = expected.get(key)

        if (!row ||
            found.has(key) ||
            !record.get('movieNode') ||
            Number(record.get('tmdbId')) !== row.tmdbId) {
          throw new Error(`Unexpected existing V2 rating: ${key}`)
        }

        found.add(key)
      }

      await batch(tx, `
        UNWIND $rows AS row
        MERGE (m:Movie {id: row.tmdbId})
        ON CREATE SET
          m.title = row.title,
          m.imageUrl = '/placeholder.svg',
          m.movielensImport = true
        SET m.movielensId = row.movieId
        FOREACH (genre IN
          CASE WHEN m.movielensImport = true
               THEN row.genres ELSE [] END |
          MERGE (g:Genre {name: genre})
          MERGE (m)-[:IN_GENRE]->(g)
        )
      `, data.movies.map(m => ({
        movieId: neo4j.int(m.movieId),
        tmdbId: neo4j.int(m.tmdbId),
        title: m.title,
        genres: m.genres
      })))

      await batch(tx, `
        UNWIND $rows AS row
        MERGE (:MovieLensUser {userId: row.userId})
      `, data.users.map(userId => ({
        userId: neo4j.int(userId)
      })))

      await batch(tx, `
        UNWIND $rows AS row
        MATCH (u:MovieLensUser {userId: row.userId})
        MATCH (m:Movie {
          id: row.tmdbId,
          movielensId: row.movieId
        })
        MERGE (u)-[r:RATED]->(m)
        SET r.rating = row.rating,
            r.timestamp = row.timestamp
      `, data.ratings.map(r => ({
        userId: neo4j.int(r.userId),
        movieId: neo4j.int(r.movieId),
        tmdbId: neo4j.int(r.tmdbId),
        rating: r.rating,
        timestamp: neo4j.int(r.timestamp)
      })))

      const result = await tx.run(`
        MATCH (:MovieLensUser)-[r:RATED]->()
        RETURN count(r) AS total
      `)

      const total = result.records[0].get('total').toNumber()

      if (total !== data.ratings.length) {
        throw new Error('Imported rating count mismatch')
      }

      const mapped = await tx.run(`
        MATCH (m:Movie)
        WHERE m.movielensId IS NOT NULL
        RETURN count(m) AS total
      `)

      if (
        mapped.records[0].get('total').toNumber()
        !== data.movies.length
      ) {
        throw new Error('Imported movie count mismatch')
      }

      const users = await tx.run(`
        MATCH (u:MovieLensUser)
        RETURN count(u) AS total
      `)

      if (
        users.records[0].get('total').toNumber()
        !== data.users.length
      ) {
        throw new Error('Imported user count mismatch')
      }
    })

    console.log('Training graph imported successfully.')
  } finally {
    await session.close()
    await driver.close()
  }
}

module.exports = { loadData }

if (require.main === module) {
  main().catch(error => {
    console.error('Import failed:', error.message)
    process.exitCode = 1
  })
}