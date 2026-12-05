
const neo4j = require('neo4j-driver')
const { openDriver } = require('./db-config.cjs')

const TMDB_BASE = 'https://api.themoviedb.org/3'
const IMAGE_BASE = 'https://image.tmdb.org/t/p/w500'

const DEMO_IDS = [
  13, 278, 280, 238, 85,
  857, 807, 329, 197, 122
]

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms))

async function fetchMovie(id, apiKey) {
  const url = new URL(`${TMDB_BASE}/movie/${id}`)

  url.searchParams.set('api_key', apiKey)
  url.searchParams.set('language', 'en-US')

  for (let attempt = 1; attempt <= 4; attempt++) {
    let response

    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(15000)
      })
    } catch {
      if (attempt === 4) {
        throw new Error('TMDB connection failed')
      }

      await sleep(attempt * 2000)
      continue
    }

    if (response.status === 404) {
      return null
    }

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      throw new Error('TMDB authentication failed')
    }

    if (
      response.status === 429 ||
      response.status >= 500
    ) {
      if (attempt === 4) {
        throw new Error(
          `TMDB unavailable: HTTP ${response.status}`
        )
      }

      const retryAfter = Number(
        response.headers.get('retry-after')
      )

      const delay = Math.max(
        attempt * 2000,
        Number.isFinite(retryAfter)
          ? retryAfter * 1000
          : 0
      )

      await sleep(delay)
      continue
    }

    if (!response.ok) {
      throw new Error(
        `TMDB request failed: HTTP ${response.status}`
      )
    }

    const movie = await response.json()

    if (movie.id !== id) {
      throw new Error('TMDB movie ID mismatch')
    }

    return movie
  }

  throw new Error('TMDB request failed')
}

function buildMetadata(movie) {
  const releaseYear = movie.release_date
    ? Number(movie.release_date.slice(0, 4))
    : null

  return {
    imageUrl: movie.poster_path
      ? `${IMAGE_BASE}${movie.poster_path}`
      : null,

    synopsis: movie.overview || null,

    releaseYear:
      Number.isInteger(releaseYear) &&
      releaseYear > 0
        ? neo4j.int(releaseYear)
        : null,

    voteAverage:
      typeof movie.vote_average === 'number'
        ? movie.vote_average
        : null,

    voteCount:
      Number.isSafeInteger(movie.vote_count)
        ? neo4j.int(movie.vote_count)
        : null
  }
}

async function main() {
  const args = process.argv.slice(2)

  const allowedArgs = [
    '--demo',
    '--all',
    '--apply-local'
  ]

  if (args.some(arg => !allowedArgs.includes(arg))) {
    throw new Error('Unknown command-line argument')
  }

  const demo = args.includes('--demo')
  const all = args.includes('--all')
  const apply = args.includes('--apply-local')

  if (demo === all) {
    throw new Error('Choose either --demo or --all')
  }

  const apiKey = process.env.TMDB_API_KEY

  if (!apiKey || !apiKey.trim()) {
    throw new Error('Missing TMDB_API_KEY')
  }

  if (
    apply &&
    !/^bolt:\/\/(localhost|127\.0\.0\.1):\d+$/.test(
      process.env.NEO4J_URI || ''
    )
  ) {
    throw new Error(
      'Database updates require a local Bolt URI'
    )
  }

  const driver = openDriver()
  const session = driver.session()

  const stats = {
    selected: 0,
    updated: 0,
    postersFound: 0,
    noPoster: 0,
    notFound: 0
  }

  try {
    const result = await session.executeRead(tx =>
      tx.run(
        `
        MATCH (m:Movie)
        WHERE m.movielensId IS NOT NULL
          AND m.movielensImport = true
          AND coalesce(m.developmentSeed, false) = false
          AND (
            $all = true OR m.id IN $demoIds
          )
          AND m.tmdbEnrichedAt IS NULL

        RETURN m.id AS id,
               m.title AS title
        ORDER BY id
        `,
        {
          all,
          demoIds: DEMO_IDS.map(id => neo4j.int(id))
        }
      )
    )

    const movies = result.records.map(record => ({
      id: Number(record.get('id')),
      title: record.get('title')
    }))

    stats.selected = movies.length

    console.log(
      apply ? 'LOCAL UPDATE MODE' : 'DRY RUN MODE'
    )

    console.log('Selected movies:', movies.length)

    if (!apply) {
      console.table(movies.slice(0, 10))
      console.log('No database changes made.')
      return
    }

    for (let i = 0; i < movies.length; i++) {
      const movie = movies[i]

      const metadata = await fetchMovie(
        movie.id,
        apiKey.trim()
      )

      if (!metadata) {
        stats.notFound++

        console.log(
          `[${i + 1}/${movies.length}] ` +
          `TMDB ID ${movie.id}: not found`
        )

        await sleep(250)
        continue
      }

      const properties = buildMetadata(metadata)

      const update = await session.executeWrite(tx =>
        tx.run(
          `
          MATCH (m:Movie {id: $id})
          WHERE m.movielensId IS NOT NULL
            AND m.movielensImport = true
            AND coalesce(m.developmentSeed, false) = false
            AND m.tmdbEnrichedAt IS NULL

          SET m.imageUrl =
                coalesce($imageUrl, m.imageUrl),
              m.synopsis =
                coalesce($synopsis, m.synopsis),
              m.releaseYear =
                coalesce($releaseYear, m.releaseYear),
              m.voteAverage =
                coalesce($voteAverage, m.voteAverage),
              m.voteCount =
                coalesce($voteCount, m.voteCount),
              m.tmdbEnrichedAt = datetime()

          RETURN count(m) AS updated
          `,
          {
            id: neo4j.int(movie.id),
            ...properties
          }
        )
      )

      const updated = Number(
        update.records[0].get('updated')
      )

      if (updated !== 1) {
        throw new Error(
          `Unexpected update count for movie ${movie.id}`
        )
      }

      stats.updated++

      if (properties.imageUrl) {
        stats.postersFound++
      } else {
        stats.noPoster++
      }

      console.log(
        `[${i + 1}/${movies.length}] ` +
        `${movie.title}: ` +
        (properties.imageUrl
          ? 'poster added'
          : 'metadata added, no poster')
      )

      await sleep(250)
    }
  } finally {
    console.table(stats)

    await session.close()
    await driver.close()
  }
}

main().catch(error => {
  console.error(
    'Metadata enrichment failed:',
    error.message
  )

  process.exitCode = 1
})
