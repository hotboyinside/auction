import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createIdempotentCommands } from '../../packages/postgres/src/index.js'

test('idempotent commands reject invalid identity and JSON numbers before connecting', async () => {
  const commands = createIdempotentCommands(
    { connect: async () => assert.fail('Unexpected database connection') },
    'auctions',
  )

  const command = {
    actorId: 'actor',
    operation: 'fixture.create',
    targetId: null,
    key: randomUUID(),
    body: { price: 100 },
    authorize: async () => {},
    execute: async () => 'fixture-result',
  }

  await assert.rejects(commands.run({ ...command, targetId: '' }), /target ID/)
  await assert.rejects(
    commands.run({ ...command, body: { items: [NaN] } }),
    /finite numbers/,
  )
})
