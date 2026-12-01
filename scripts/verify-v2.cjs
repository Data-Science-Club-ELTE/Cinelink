const assert = require('node:assert/strict')
const { openDriver } = require('./db-config.cjs')
const { loadData } = require('./import-movielens.cjs')

async function main() {
  const data = loadData()
  const driver = openDriver()
  const session = driver.session()

  try {
    const result = await session.run(`
      MATCH (u:MovieLensUser)-[r:RATED]->(m:Movie)
      RETURN u.userId AS userId,
             m.movielensId AS movieId,
             m.id AS tmdbId,
             r.rating AS rating,
             r.timestamp AS timestamp
    `)

    const expected = new Map(
      data.ratings.map(r => [
        `${r.userId}:${r.movieId}`, r
      ])
    )

    const testKeys = new Set(
      data.test.map(r => `${r.userId}:${r.movieId}`)
    )

    const seen = new Set()

    for (const record of result.records) {
      const key = `${record.get('userId')}:${record.get('movieId')}`

      assert.ok(!seen.has(key), `Duplicate rating: ${key}`)
      assert.ok(!testKeys.has(key), `Test leakage: ${key}`)
      assert.ok(expected.has(key), `Unexpected rating: ${key}`)

      const row = expected.get(key)

      assert.equal(Number(record.get('tmdbId')), row.tmdbId)
      assert.equal(Number(record.get('rating')), row.rating)
      assert.equal(Number(record.get('timestamp')), row.timestamp)

      seen.add(key)
    }

    assert.equal(seen.size, expected.size)

    console.log('PASS: Training ratings match source data')
    console.log('PASS: No duplicate rating relationships')
    console.log('PASS: No test-set leakage')
    console.log('PASS: Rating properties and TMDB IDs match')

    const users = await session.run(`
      MATCH (u:MovieLensUser)
      RETURN count(u) AS total,
             count(DISTINCT u.userId) AS uniqueIds
    `)

    const total = Number(users.records[0].get('total'))
    const unique = Number(users.records[0].get('uniqueIds'))

    assert.equal(total, data.users.length)
    assert.equal(total, unique)

    console.log('PASS: MovieLens user counts and uniqueness')

    const movies = await session.run(`
      MATCH (m:Movie)
      WHERE m.movielensId IS NOT NULL
      RETURN m.movielensId AS movieId, m.id AS tmdbId
    `)

    const expectedMovies = new Map(
      data.movies.map(m => [m.movieId, m.tmdbId])
    )

    assert.equal(movies.records.length, expectedMovies.size)

    const seenMovies = new Set()

    for (const record of movies.records) {
      const movieId = Number(record.get('movieId'))

      assert.ok(!seenMovies.has(movieId))
      assert.equal(
        Number(record.get('tmdbId')),
        expectedMovies.get(movieId)
      )

      seenMovies.add(movieId)
    }

    console.log('PASS: Movie mappings and uniqueness')

    const mixed = await session.run(`
      MATCH (u:MovieLensUser:User)
      RETURN count(u) AS total
    `)

    assert.equal(Number(mixed.records[0].get('total')), 0)

    console.log('PASS: Website and MovieLens users are separate')

    console.table({
      movieLensUsers: total,
      mappedMovies: movies.records.length,
      trainingRelationships: seen.size,
      testLeakage: 0,
      duplicateRatings: 0
    })

    console.log('All V2 integrity checks passed.')
  } finally {
    await session.close()
    await driver.close()
  }
}

main().catch(error => {
  console.error('Validation failed:', error.message)
  process.exitCode = 1
})