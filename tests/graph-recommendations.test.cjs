
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const neo4j = require('neo4j-driver')

const {
  recommendGraph,
  writeRecommendations
} = require('../scripts/recommend-graph.cjs')

function mockSession(rows = []) {
  return {
    executeRead: async callback => callback({
      run: async () => ({
        records: rows.map(row => ({
          get: key => row[key]
        }))
      })
    })
  }
}

test('graph recommender returns ranked movie records', async () => {
  const session = mockSession([
    {
      movieId: neo4j.int(100),
      tmdbId: neo4j.int(200),
      title: 'Movie A',
      score: neo4j.int(12),
      supportingUsers: neo4j.int(3)
    },
    {
      movieId: neo4j.int(101),
      tmdbId: neo4j.int(201),
      title: 'Movie B',
      score: neo4j.int(8),
      supportingUsers: neo4j.int(2)
    }
  ])

  const rows = await recommendGraph(session, 1, 10)

  assert.equal(rows.length, 2)
  assert.equal(rows[0].rank, 1)
  assert.equal(rows[1].rank, 2)
  assert.equal(rows[0].userId, 1)
  assert.equal(rows[0].movieId, 100)
  assert.equal(rows[0].tmdbId, 200)
  assert.equal(rows[0].title, 'Movie A')
  assert.equal(rows[0].score, 12)
  assert.equal(rows[0].supportingUsers, 3)
})

test('user without candidates receives an empty list', async () => {
  const rows = await recommendGraph(
    mockSession(), 442, 10
  )

  assert.deepEqual(rows, [])
})

test('invalid user IDs are rejected', async () => {
  for (const id of [0, -1, 1.5, 'abc']) {
    await assert.rejects(
      recommendGraph(mockSession(), id, 10),
      /positive integer/
    )
  }
})

test('invalid K values are rejected', async () => {
  for (const k of [0, -1, 2.5, 'abc']) {
    await assert.rejects(
      recommendGraph(mockSession(), 1, k),
      /positive integer/
    )
  }
})

test('invalid rating thresholds are rejected', async () => {
  for (const threshold of [0, 6, NaN, Infinity]) {
    await assert.rejects(
      recommendGraph(mockSession(), 1, 10, threshold),
      /Invalid rating threshold/
    )
  }
})

test('query receives correct recommendation parameters', async () => {
  const session = {
    executeRead: async callback => callback({
      run: async (query, params) => {
        assert.equal(params.userId.toNumber(), 1)
        assert.equal(params.k.toNumber(), 5)
        assert.equal(params.threshold, 4.0)

        return { records: [] }
      }
    })
  }

  await recommendGraph(session, 1, 5)
})

test('CSV output is compatible with Python evaluation', () => {
  const dir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'cinelink-graph-')
  )

  try {
    const output = path.join(dir, 'recommendations.csv')

    writeRecommendations([
      {
        userId: 1,
        rank: 1,
        movieId: 100,
        score: 12
      },
      {
        userId: 1,
        rank: 2,
        movieId: 101,
        score: 8
      }
    ], output)

    assert.equal(
      fs.readFileSync(output, 'utf8'),
      'userId,rank,movieId,score\n1,1,100,12\n1,2,101,8\n'
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('empty recommendations produce a valid CSV header', () => {
  const dir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'cinelink-empty-')
  )

  try {
    const output = path.join(dir, 'empty.csv')

    writeRecommendations([], output)

    assert.equal(
      fs.readFileSync(output, 'utf8'),
      'userId,rank,movieId,score\n'
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
