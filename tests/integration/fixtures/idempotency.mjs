import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { createIdempotentCommands } from '../../../packages/postgres/dist/index.js'

const [service, actorId, table, isolation] = process.argv.slice(2)
assert.ok(service === 'auctions' || service === 'deals')
assert.match(table, /^back004_test_[0-9a-f]{32}$/)

const require = createRequire(
  new URL('../../../services/' + service + '/package.json', import.meta.url),
)
const { Pool } = require('pg')
const pool = new Pool({
  connectionString: process.env[service.toUpperCase() + '_DATABASE_URL'],
  application_name: actorId,
  max: 4,
})
const commands = createIdempotentCommands(pool, service)
const target = service + '.' + table
const insert = async (client) => {
  const id = randomUUID()
  await client.query(`INSERT INTO ${target} (id, version) VALUES ($1, 1)`, [id])

  return id
}

const command = {
  actorId,
  operation: 'fixture.create',
  targetId: null,
  key: randomUUID(),
  body: { title: 'Lot', items: [{ price: 123, id: 'item' }, null] },
  authorize: async () => {},
  execute: insert,
}
const notExecuted = () => assert.fail('A replay must not execute the command')
const firstEntered = Promise.withResolvers()
const allowFirstCommit = Promise.withResolvers()
const first = commands.run({
  ...command,
  execute: async (client) => {
    const {
      rows: [settings],
    } = await client.query('SHOW default_transaction_isolation')
    assert.equal(settings.default_transaction_isolation, isolation)
    const id = await insert(client)
    firstEntered.resolve()
    await allowFirstCommit.promise

    return id
  },
})

let second
try {
  await Promise.race([firstEntered.promise, first])
  second = commands.run({
    ...command,
    key: command.key.toUpperCase(),
    body: { items: [{ id: 'item', price: 123 }, null], title: 'Lot' },
    execute: notExecuted,
  })

  let isWaiting = false

  for (let attempt = 0; attempt < 150 && !isWaiting; attempt++) {
    const { rows } = await pool.query(
      `SELECT 1 FROM pg_locks JOIN pg_stat_activity USING (pid)
        WHERE locktype = 'advisory' AND NOT granted AND application_name = $1`,
      [actorId],
    )
    isWaiting = rows.length > 0

    if (!isWaiting) {
      await delay(10)
    }
  }

  assert.equal(
    isWaiting,
    true,
    'Second command should wait on the first transaction',
  )
  allowFirstCommit.resolve()
  const [created, replay] = await Promise.all([first, second])
  assert.equal(created.kind, 'executed')
  assert.deepEqual(replay, { kind: 'replayed', resultRef: created.resultRef })

  const {
    rows: [totals],
  } = await pool.query(`SELECT count(*)::int AS count FROM ${target}`)
  assert.equal(totals.count, 1)
  await pool.query(`UPDATE ${target} SET version = 2 WHERE id = $1`, [
    created.resultRef,
  ])
  await assert.rejects(
    commands.run({
      ...command,
      authorize: async () => {
        throw new Error('Access denied')
      },
      execute: notExecuted,
    }),
    /Access denied/,
  )

  const checkVersion = async (client) => {
    const {
      rows: [resource],
    } = await client.query(`SELECT version FROM ${target} WHERE id = $1`, [
      created.resultRef,
    ])

    if (resource.version !== 1) {
      throw new Error('Stale ETag')
    }

    return insert(client)
  }

  assert.deepEqual(
    await commands.run({ ...command, execute: checkVersion }),
    replay,
  )
  await assert.rejects(
    commands.run({
      ...command,
      key: randomUUID(),
      execute: checkVersion,
    }),
    /Stale ETag/,
  )
  assert.deepEqual(
    await commands.run({
      ...command,
      body: { ...command.body, items: [null, command.body.items[0]] },
      execute: notExecuted,
    }),
    { kind: 'keyReused' },
  )

  const arrayCommand = { ...command, key: randomUUID(), body: [] }
  assert.equal((await commands.run(arrayCommand)).kind, 'executed')
  assert.deepEqual(
    await commands.run({
      ...arrayCommand,
      body: new Array(1),
      execute: notExecuted,
    }),
    { kind: 'keyReused' },
  )

  const legacy = { ...command, key: randomUUID(), body: { name: ' Lot ' } }
  const legacyResult = await commands.run(legacy)
  assert.deepEqual(
    await commands.run({
      ...legacy,
      body: { name: 'Lot' },
      legacyBody: legacy.body,
      execute: notExecuted,
    }),
    { kind: 'replayed', resultRef: legacyResult.resultRef },
  )

  const nullableArrayCommand = { ...command, key: randomUUID(), body: [null] }
  const nullableArrayResult = await commands.run(nullableArrayCommand)
  assert.deepEqual(
    await commands.run({
      ...nullableArrayCommand,
      body: new Array(1),
      execute: notExecuted,
    }),
    { kind: 'replayed', resultRef: nullableArrayResult.resultRef },
  )

  for (const scope of [
    { actorId: actorId + '-other' },
    { operation: 'fixture.other' },
    { targetId: 'other-target' },
  ]) {
    assert.equal(
      (await commands.run({ ...command, ...scope })).kind,
      'executed',
    )
  }

  let rolledBackId
  const anotherCommand = { ...command, key: randomUUID() }
  await assert.rejects(
    commands.run({
      ...anotherCommand,
      execute: async (client) => {
        rolledBackId = await insert(client)

        return null
      },
    }),
    { code: '23502' },
  )
  const { rowCount } = await pool.query(
    `SELECT 1 FROM ${target} WHERE id = $1`,
    [rolledBackId],
  )
  assert.equal(rowCount, 0)
  assert.equal((await commands.run(anotherCommand)).kind, 'executed')
} finally {
  allowFirstCommit.resolve()
  await Promise.allSettled([first, second])
  await pool.end()
}
