
const fs = require('node:fs')
const path = require('node:path')
const neo4j = require('neo4j-driver')
const { openDriver } = require('./db-config.cjs')

const QUERY = `
  MATCH (target:MovieLensUser {userId: $userId})
        -[a:RATED]->(shared:Movie)
        <-[b:RATED]-(neighbor:MovieLensUser)

  WHERE target <> neighbor
    AND a.rating >= $threshold
    AND b.rating >= $threshold

  WITH target, neighbor,
       count(DISTINCT shared) AS similarity

  MATCH (neighbor)-[r:RATED]->(candidate:Movie)

  WHERE r.rating >= $threshold
    AND candidate.movielensId IS NOT NULL
    AND NOT EXISTS {
      MATCH (target)-[:RATED]->(candidate)
    }

  WITH candidate,
       sum(similarity) AS score,
       count(DISTINCT neighbor) AS supportingUsers

  RETURN candidate.movielensId AS movieId,
         candidate.id AS tmdbId,
         candidate.title AS title,
         score,
         supportingUsers

  ORDER BY score DESC,
           supportingUsers DESC,
           movieId ASC

  LIMIT $k
`

function positiveInteger(value, name) {
  const number = Number(value)

  if (!Number.isSafeInteger(number) || number < 1) {
    throw new Error(`${name} must be a positive integer`)
  }

  return number
}

async function recommendGraph(
  session,
  userId,
  k = 10,
  threshold = 4.0
) {
  userId = positiveInteger(userId, 'userId')
  k = positiveInteger(k, 'k')

  if (!Number.isFinite(threshold) ||
      threshold < 0.5 || threshold > 5) {
    throw new Error('Invalid rating threshold')
  }

  const result = await session.executeRead(tx =>
    tx.run(QUERY, {
      userId: neo4j.int(userId),
      threshold,
      k: neo4j.int(k)
    })
  )

  return result.records.map((record, index) => ({
    userId,
    rank: index + 1,
    movieId: Number(record.get('movieId')),
    tmdbId: Number(record.get('tmdbId')),
    title: record.get('title'),
    score: Number(record.get('score')),
    supportingUsers: Number(
      record.get('supportingUsers')
    )
  }))
}

function writeRecommendations(rows, output) {
  const lines = ['userId,rank,movieId,score']

  for (const row of rows) {
    lines.push([
      row.userId,
      row.rank,
      row.movieId,
      row.score
    ].join(','))
  }

  fs.mkdirSync(path.dirname(output), {
    recursive: true
  })

  fs.writeFileSync(
    output,
    lines.join('\n') + '\n',
    'utf8'
  )
}

async function main() {
  const args = process.argv.slice(2)

  const allUsers = args.includes('--all-users')
  const userIndex = args.indexOf('--user-id')
  const kIndex = args.indexOf('--k')
  const outIndex = args.indexOf('--out')

  const userId = userIndex >= 0
    ? positiveInteger(args[userIndex + 1], 'userId')
    : 1

  const k = kIndex >= 0
    ? positiveInteger(args[kIndex + 1], 'k')
    : 10

  const output = outIndex >= 0
    ? args[outIndex + 1]
    : allUsers
      ? 'data/processed/graph_top10.csv'
      : `data/processed/graph_user_${userId}.csv`

  if (!output) {
    throw new Error('Missing output path')
  }

  const driver = openDriver()

  const session = driver.session({
    defaultAccessMode: neo4j.session.READ
  })

  try {
    let users = [userId]

    if (allUsers) {
      const result = await session.run(`
        MATCH (u:MovieLensUser)
        RETURN u.userId AS userId
        ORDER BY userId
      `)

      users = result.records.map(record =>
        Number(record.get('userId'))
      )
    }

    if (!users.length) {
      throw new Error('No MovieLens users found')
    }

    const recommendations = []
    let shortLists = 0

    for (let i = 0; i < users.length; i++) {
      const rows = await recommendGraph(
        session,
        users[i],
        k
      )

      recommendations.push(...rows)

      if (rows.length < k) {
        shortLists++
      }

      if (!allUsers) {
        console.table(rows)
      } else if (
        (i + 1) % 50 === 0 ||
        i + 1 === users.length
      ) {
        console.log(
          `Processed ${i + 1}/${users.length} users`
        )
      }
    }

    writeRecommendations(recommendations, output)

    console.log('Graph recommendations completed.')
    console.log('Users processed:', users.length)
    console.log('Recommendations:', recommendations.length)
    console.log('Users with fewer than K:', shortLists)
    console.log('Saved to:', output)

  } finally {
    await session.close()
    await driver.close()
  }
}

module.exports = {
  QUERY,
  recommendGraph,
  writeRecommendations
}

if (require.main === module) {
  main().catch(error => {
    console.error('Recommendation failed:', error.message)
    process.exitCode = 1
  })
}
