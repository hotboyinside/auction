import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import {
  rabbitEventTypes,
  readEventEnvelope,
} from '../../packages/event-contracts/src/index.js'

test('message payload supports JSON text that PostgreSQL can store', () => {
  const envelope = {
    id: randomUUID(),
    type: rabbitEventTypes.lotWon,
    version: 1,
    occurredAt: new Date().toISOString(),
    payload: { items: [{ title: 'Камера 📷' }, null] },
  }

  assert.deepEqual(readEventEnvelope(envelope), envelope)

  for (const payload of [
    { items: ['before\u0000after'] },
    { title: '\uD800' },
    { ['key\u0000']: 'value' },
    { price: Number.POSITIVE_INFINITY },
    new Date(),
  ]) {
    assert.equal(readEventEnvelope({ ...envelope, payload }), undefined)
  }
})
