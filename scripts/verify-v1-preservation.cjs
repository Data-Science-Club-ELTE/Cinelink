const fs = require('node:fs')
const assert = require('node:assert/strict')
const { openDriver } = require('./db-config.cjs')
const { loadData } = require('./import-movielens.cjs')

const SNAPSHOT = 'data/processed/v1_snapshot.json'

async function main() {
  const snapshot = JSON.parse(
    fs.readFileSync(SNAPSHOT, 'utf8')
  )

  const driver = openDriver()
  const session = driver.session()

  try {
    const nodes = await session.run(`
      MATCH (n)
      WHERE elementId(n) IN $ids
      RETURN elementId(n) AS id,
             labels(n) AS labels,
             properties(n) AS properties
      ORDER BY id
    `, {
      ids: snapshot.nodes.map(n => n.id)
    })

    const relationships = await session.run(`
      MATCH (a)-[r]->(b)
      WHERE elementId(r) IN $ids
      RETURN elementId(r) AS id,
             elementId(a) AS source,
             elementId(b) AS target,
             type(r) AS type,
             properties(r) AS properties
      ORDER BY id
    `, {
      ids: snapshot.relationships.map(r => r.id)
    })

    assert.deepEqual(
      JSON.parse(JSON.stringify(
        nodes.records.map(r => r.toObject())
      )),
      snapshot.nodes
    )

    assert.deepEqual(
      JSON.parse(JSON.stringify(
        relationships.records.map(r => r.toObject())
      )),
      snapshot.relationships
    )

    console.log('PASS: All original V1 nodes preserved')
    console.log('PASS: All original V1 relationships preserved')

    const users = await session.run(`
      MATCH (u:MovieLensUser)
      RETURN u.userId AS userId
    `)

    const actual = users.records
      .map(r => Number(r.get('userId')))
      .sort((a, b) => a - b)

    const expected = [...loadData().users]
      .sort((a, b) => a - b)

    assert.deepEqual(actual, expected)

    console.log(`PASS: All ${expected.length} MovieLens user IDs match`)
    console.log('Additional integrity checks passed.')
  } finally {
    await session.close()
    await driver.close()
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})