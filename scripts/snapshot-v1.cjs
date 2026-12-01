const fs = require('node:fs')
const { openDriver } = require('./db-config.cjs')

const OUTPUT = 'data/processed/v1_snapshot.json'

async function main() {
  if (fs.existsSync(OUTPUT)) {
    throw new Error(
      'Snapshot already exists. Refusing to overwrite it.'
    )
  }

  const driver = openDriver()
  const session = driver.session()

  try {
    const existing = await session.run(`
      MATCH (n)
      WHERE n:MovieLensUser
         OR n.movielensId IS NOT NULL
      RETURN count(n) AS total
    `)

    if (Number(existing.records[0].get('total')) !== 0) {
      throw new Error(
        'V2 data already exists. Capture must precede import.'
      )
    }

    const nodes = await session.run(`
      MATCH (n)
      RETURN elementId(n) AS id,
             labels(n) AS labels,
             properties(n) AS properties
      ORDER BY id
    `)

    const relationships = await session.run(`
      MATCH (a)-[r]->(b)
      RETURN elementId(r) AS id,
             elementId(a) AS source,
             elementId(b) AS target,
             type(r) AS type,
             properties(r) AS properties
      ORDER BY id
    `)

    const snapshot = {
      nodes: nodes.records.map(r => r.toObject()),
      relationships: relationships.records.map(r => r.toObject())
    }

    fs.mkdirSync('data/processed', { recursive: true })

    fs.writeFileSync(
      OUTPUT,
      JSON.stringify(snapshot, null, 2),
      { flag: 'wx' }
    )

    console.log('V1 snapshot saved')
    console.log('Nodes:', snapshot.nodes.length)
    console.log('Relationships:', snapshot.relationships.length)
  } finally {
    await session.close()
    await driver.close()
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})