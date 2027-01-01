import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { readLotWonEvent } from '@auction/event-contracts'
import {
  createInbox,
  handleRabbitDelivery,
  runRabbitWorker,
} from '@auction/messaging'
import type { FastifyBaseLogger, FastifyPluginAsync } from 'fastify'
import type { Pool } from 'pg'
import { orderRetryPollMs } from '../constants/timing.js'
import { insertVictoryOrder } from '../modules/orders/orders.repository.js'

const queue = 'auction.orders'

export function createOrdersInbox(pool: Pool) {
  return createInbox(pool, 'deals', {
    consumer: queue,
    accepts: (event) => readLotWonEvent(event) !== undefined,
    async apply(client, event) {
      const victory = readLotWonEvent(event)

      if (!victory) {
        throw new Error('Invalid lot victory')
      }

      await insertVictoryOrder(client, victory.payload)
    },
  })
}

type OrdersInbox = ReturnType<typeof createOrdersInbox>

async function retryOrders(
  inbox: OrdersInbox,
  signal: AbortSignal,
  log: FastifyBaseLogger,
) {
  while (!signal.aborted) {
    try {
      const result = await inbox.retryNext()

      if (result === 'quarantined' || result === 'retryScheduled') {
        log.warn({ result }, 'Order retry failed')
      }

      if (result !== 'idle') {
        continue
      }
    } catch {
      log.warn('Order inbox is temporarily unavailable')
    }

    await delay(orderRetryPollMs, undefined, { signal }).catch(() => undefined)
  }
}

async function runOrdersConsumer(
  pool: Pool,
  brokerUrl: string,
  signal: AbortSignal,
  log: FastifyBaseLogger,
) {
  const inbox = createOrdersInbox(pool)
  const consumer = runRabbitWorker(
    brokerUrl,
    signal,
    () => log.warn('Order consumer will reconnect'),
    async (connection, sessionSignal, reconnect) => {
      const channel = await connection.createChannel()
      channel.on('error', reconnect)
      channel.once('close', reconnect)
      await channel.prefetch(1)
      const pending = new Set<Promise<void>>()

      try {
        await channel.consume(
          queue,
          (message) => {
            if (!message) {
              reconnect()

              return
            }

            const delivery = handleRabbitDelivery(channel, message, inbox)
              .then((result) => {
                if (result !== 'processed' && result !== 'duplicate') {
                  log.warn({ result }, 'Order message could not be processed')
                }
              })
              .catch(() => {
                if (!sessionSignal.aborted) {
                  log.warn('Order delivery interrupted')
                }

                reconnect()
              })
              .finally(() => pending.delete(delivery))

            pending.add(delivery)
          },
          { noAck: false },
        )

        if (!sessionSignal.aborted) {
          await once(sessionSignal, 'abort')
        }
      } finally {
        await channel.close().catch(() => undefined)
        await Promise.all(pending)
      }
    },
  )

  // Уже принятые сообщения остаются в PostgreSQL, даже когда брокер недоступен.
  await Promise.all([consumer, retryOrders(inbox, signal, log)])
}

export const ordersConsumer: FastifyPluginAsync<{
  pool: Pool
  brokerUrl: string
}> = async (app, { pool, brokerUrl }) => {
  const shutdown = new AbortController()
  let consumer: Promise<void> | undefined

  app.addHook('onReady', async () => {
    consumer = runOrdersConsumer(pool, brokerUrl, shutdown.signal, app.log)
  })

  app.addHook('preClose', async () => {
    shutdown.abort()
    await consumer
  })
}
