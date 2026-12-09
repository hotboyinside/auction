import { randomUUID } from 'node:crypto'
import { readEventEnvelope } from '@auction/event-contracts'
import type { Channel, ConfirmChannel, ConsumeMessage, Message } from 'amqplib'
import type { Inbox } from './inbox.js'
import { PublishError, type PublishMessage } from './outbox.js'
import { deliverySettings } from './settings.js'

export function createRabbitPublisher(channel: ConfirmChannel): PublishMessage {
  return ({ exchange, envelope }) =>
    new Promise<void>((resolve, reject) => {
      const attemptId = randomUUID()
      let wasReturned = false

      function onReturn(message: Message) {
        if (message.properties.correlationId === attemptId) {
          wasReturned = true
        }
      }

      function onClose() {
        settle(new PublishError('not_confirmed'))
      }

      function settle(error?: PublishError) {
        clearTimeout(timer)
        channel.removeListener('return', onReturn)
        channel.removeListener('close', onClose)
        channel.removeListener('error', onClose)

        if (error) {
          reject(error)
        } else {
          resolve()
        }
      }

      const timer = setTimeout(() => {
        settle(new PublishError('confirm_timeout'))
        void channel.close().catch(() => undefined)
      }, deliverySettings.confirmTimeoutMs)

      channel.on('return', onReturn)
      channel.once('close', onClose)
      channel.once('error', onClose)

      try {
        channel.publish(
          exchange,
          envelope.type,
          Buffer.from(JSON.stringify(envelope)),
          {
            mandatory: true,
            persistent: true,
            contentType: 'application/json',
            messageId: envelope.id,
            correlationId: attemptId,
            type: envelope.type,
          },
          (error) => {
            if (wasReturned) {
              settle(new PublishError('unroutable'))
            } else {
              settle(error ? new PublishError('not_confirmed') : undefined)
            }
          },
        )
      } catch {
        settle(new PublishError('not_confirmed'))
      }
    })
}

function decode(message: ConsumeMessage) {
  try {
    const envelope = readEventEnvelope(
      JSON.parse(message.content.toString('utf8')),
    )

    if (
      message.properties.contentType === 'application/json' &&
      envelope?.id === message.properties.messageId &&
      envelope?.type === message.fields.routingKey
    ) {
      return envelope
    }
  } catch {
    return
  }
}

export async function handleRabbitDelivery(
  channel: Pick<Channel, 'ack' | 'reject'>,
  message: ConsumeMessage,
  inbox: Pick<Inbox, 'receive'>,
) {
  const envelope = decode(message)

  if (!envelope) {
    channel.reject(message, false)

    return 'invalidEnvelope'
  }

  const outcome = await inbox.receive(envelope)

  if (outcome === 'unsupported' || outcome === 'idConflict') {
    channel.reject(message, false)
  } else {
    channel.ack(message)
  }

  return outcome
}
