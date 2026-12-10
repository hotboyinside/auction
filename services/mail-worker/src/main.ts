import { once } from 'node:events'
import { createServer } from 'node:http'
import { runRabbitWorker, handleRabbitDelivery } from '@auction/messaging'
import nodemailer from 'nodemailer'
import { readConfig } from './config.js'
import { smtpTimeouts } from './constants/timing.js'
import { createNotificationHandler, createOtpHandler } from './delivery.js'

const config = readConfig()
const stop = new AbortController()
const healthPort = 3003
const readyQueues = new Set<string>()
const otpQueue = 'auction.email.otp'
const notificationQueue = 'auction.email.notifications'

const healthServer = createServer((request, response) => {
  if (request.method !== 'GET' || request.url !== '/health/ready') {
    response.writeHead(404).end()

    return
  }

  const isReady =
    !stop.signal.aborted &&
    readyQueues.has(otpQueue) &&
    readyQueues.has(notificationQueue)

  response.writeHead(isReady ? 200 : 503).end()
})

function smtpPool(maxConnections: number) {
  return nodemailer.createTransport({
    ...config.smtp,
    pool: true,
    maxConnections,
    maxRequeues: 0,
    connectionTimeout: smtpTimeouts.connectionMs,
    greetingTimeout: smtpTimeouts.greetingMs,
    socketTimeout: smtpTimeouts.socketMs,
  })
}

const otpPool = smtpPool(1)
const notificationPool = smtpPool(2)
const otp = createOtpHandler(config.auctionsOrigin, config.token, (mail) =>
  otpPool.sendMail({ from: config.from, ...mail }),
)

const notification = createNotificationHandler(
  config.notificationOwners,
  config.publicOrigin,
  config.token,
  (mail) => notificationPool.sendMail({ from: config.from, ...mail }),
)

function runQueue(queue: string, prefetch: number, handle: typeof otp) {
  return runRabbitWorker(
    config.brokerUrl,
    stop.signal,
    () => {
      console.warn('Mail consumer will reconnect', queue)
    },
    async (connection, signal, reconnect) => {
      const channel = await connection.createChannel()
      channel.on('error', reconnect)
      channel.once('close', reconnect)
      await channel.prefetch(prefetch)
      const running = new Set<Promise<void>>()

      await channel.consume(
        queue,
        (message) => {
          if (!message) {
            reconnect()

            return
          }

          const delivery = handleRabbitDelivery(channel, message, {
            async receive(event) {
              const outcome = await handle(event, signal)

              if (outcome === 'unsupported') {
                return 'unsupported'
              }

              if (outcome === 'exhausted') {
                // Отправить задание в карантин брокера без повторной доставки.
                return 'unsupported'
              }

              return 'processed'
            },
          })
            .then((result) => {
              if (result === 'unsupported' || result === 'invalidEnvelope') {
                console.warn(
                  'Mail job quarantined',
                  queue,
                  message.properties.messageId,
                )
              }
            })
            .catch(() => {
              if (!signal.aborted) {
                console.warn(
                  'Mail delivery interrupted',
                  queue,
                  message.properties.messageId,
                )
              }

              reconnect()
            })
            .finally(() => {
              running.delete(delivery)
            })

          running.add(delivery)
        },
        { noAck: false },
      )

      if (!signal.aborted) {
        readyQueues.add(queue)

        try {
          await once(signal, 'abort')
        } finally {
          readyQueues.delete(queue)
        }
      }

      await channel.close().catch(() => undefined)
      await Promise.all(running)
    },
  )
}

process.once('SIGINT', () => stop.abort())
process.once('SIGTERM', () => stop.abort())

try {
  healthServer.listen(healthPort, '127.0.0.1')
  await once(healthServer, 'listening')

  await Promise.all([
    runQueue(otpQueue, 1, otp),
    runQueue(notificationQueue, 2, notification),
  ])
} finally {
  healthServer.close()
  otpPool.close()
  notificationPool.close()
}
