import assert from 'node:assert/strict'
import test from 'node:test'
import { buildApp } from '../../services/auctions/src/app.js'
import { getPostgresPool } from '../../services/auctions/src/plugins/postgres.js'

test('each Auctions Fastify instance owns and closes its PostgreSQL pool', async (context) => {
  const databaseUrl = 'postgres://test@127.0.0.1:5432/auctions'
  const first = buildApp({ databaseUrl })
  const second = buildApp({ databaseUrl })
  await second.ready()
  context.after(() => second.close())
  await first.ready()
  context.after(() => first.close())

  const firstPool = getPostgresPool(first)
  const secondPool = getPostgresPool(second)

  assert.notEqual(firstPool, secondPool)
  assert.equal(firstPool.ended, false)
  assert.equal(secondPool.ended, false)
  await first.close()
  assert.equal(firstPool.ended, true)
  assert.equal(secondPool.ended, false)
})
