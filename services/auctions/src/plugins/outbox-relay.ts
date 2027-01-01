import { setTimeout as delay } from 'node:timers/promises'
import { rabbitExchanges } from '@auction/event-contracts'
import {
  createOutbox,
  createRabbitPublisher,
  runRabbitWorker,
} from '@auction/messaging'
import type { FastifyPluginAsync } from 'fastify'
import { outboxRelayTiming } from '../constants/timing.js'
import { getPostgresPool } from './postgres.js'

export const outboxRelay: FastifyPluginAsync<{ brokerUrl: string }> = async (
  app,
  { brokerUrl },
) => {
  const outbox = createOutbox(getPostgresPool(app), 'auctions')
  const stop = new AbortController()
  let relay: Promise<void> | undefined

  app.addHook('onReady', async () => {
    relay = runRabbitWorker(
      brokerUrl,
      stop.signal,
      () => {
        app.log.warn('RabbitMQ outbox connection will be retried')
      },
      async (connection, signal, reconnect) => {
        const channel = await connection.createConfirmChannel()
        channel.on('error', reconnect)
        channel.once('close', reconnect)
        const publish = createRabbitPublisher(channel)

        while (!signal.aborted) {
          const outcome = await outbox.publishNext(publish, [
            rabbitExchanges.emailOtp,
            rabbitExchanges.orders,
          ])

          if (outcome.kind === 'quarantined') {
            app.log.warn(
              { eventId: outcome.id },
              'Outbox publication quarantined',
            )
          }

          if (outcome.kind === 'idle') {
            await delay(outboxRelayTiming.idlePollMs, undefined, {
              signal,
            }).catch(() => undefined)
          }
        }
      },
    )
  })

  app.addHook('preClose', async () => {
    stop.abort()
    await relay
  })
}
