import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import {
  rabbitEventTypes,
  rabbitExchanges,
} from '../../packages/event-contracts/src/index.js'
import { createRabbitPublisher } from '../../packages/messaging/src/rabbit.js'
import { deliverySettings } from '../../packages/messaging/src/settings.js'

test('a missing RabbitMQ confirm times out and releases the publisher channel', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })

  const channel = Object.assign(new EventEmitter(), {
    publish: context.mock.fn(() => true),
    close: context.mock.fn(async () => {}),
  })

  const publish = createRabbitPublisher(
    channel as unknown as Parameters<typeof createRabbitPublisher>[0],
  )

  const result = assert.rejects(
    publish({
      exchange: rabbitExchanges.orders,
      envelope: {
        id: randomUUID(),
        type: rabbitEventTypes.lotWon,
        version: 1,
        occurredAt: new Date().toISOString(),
        payload: {},
      },
    }),
    { code: 'confirm_timeout' },
  )

  context.mock.timers.tick(deliverySettings.confirmTimeoutMs)
  await result
  assert.equal(channel.publish.mock.callCount(), 1)
  assert.equal(channel.close.mock.callCount(), 1)
  assert.equal(channel.listenerCount('return'), 0)
  assert.equal(channel.listenerCount('close'), 0)
  assert.equal(channel.listenerCount('error'), 0)
})
