import { setTimeout as delay } from 'node:timers/promises'
import { rabbitEventTypes, type EventEnvelope } from '@auction/event-contracts'
import { mailDeliveryTiming } from './constants/timing.js'
import { notificationMail, otpMail, type MailContent } from './templates.js'

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

type OwnerClient = {
  claim: (signal: AbortSignal) => Promise<unknown>
  finish: (leaseId: string, delivered: boolean) => Promise<void>
}

type SendMail = (
  message: MailContent & { to: string; messageId: string },
) => Promise<unknown>

type ReadyJob = Record<string, unknown> & {
  leaseId: string
  recipient: string
  expiresAt: string
}

function isReadyJob(job: Record<string, unknown>): job is ReadyJob {
  return (
    job.kind === 'ready' &&
    typeof job.leaseId === 'string' &&
    uuid.test(job.leaseId) &&
    typeof job.recipient === 'string' &&
    /^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(job.recipient) &&
    typeof job.expiresAt === 'string' &&
    Number.isFinite(Date.parse(job.expiresAt))
  )
}

function ownerClient(origin: URL, path: string, token: string): OwnerClient {
  const authorization = 'Bearer ' + token

  return {
    async claim(signal) {
      const response = await fetch(new URL(path + '/claim', origin), {
        method: 'POST',
        redirect: 'error',
        headers: { authorization },
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(mailDeliveryTiming.ownerTimeoutMs),
        ]),
      })

      if (!response.ok) {
        throw new Error('Mail owner claim failed')
      }

      return response.json()
    },
    async finish(leaseId, delivered) {
      const response = await fetch(
        new URL(path + '/delivery/' + leaseId, origin),
        {
          method: 'PUT',
          redirect: 'error',
          headers: { authorization, 'content-type': 'application/json' },
          body: JSON.stringify({ delivered }),
          // Подтверждение SMTP сохраняется и при потере канала RabbitMQ.
          signal: AbortSignal.timeout(mailDeliveryTiming.ownerTimeoutMs),
        },
      )

      if (response.status !== 204) {
        throw new Error('Mail owner completion failed')
      }
    },
  }
}

export async function deliverMail(
  owner: OwnerClient,
  eventId: string,
  render: (job: ReadyJob) => MailContent,
  send: SendMail,
  signal: AbortSignal,
) {
  while (!signal.aborted) {
    const claimed = await owner.claim(signal)

    if (!claimed || typeof claimed !== 'object') {
      throw new Error('Invalid mail owner response')
    }

    const job = claimed as Record<string, unknown>

    if (job.kind === 'finished' || job.kind === 'exhausted') {
      return job.kind
    }

    if (
      job.kind === 'deferred' &&
      typeof job.retryAfterMs === 'number' &&
      Number.isFinite(job.retryAfterMs) &&
      job.retryAfterMs > 0
    ) {
      await delay(
        Math.min(job.retryAfterMs, mailDeliveryTiming.maxDeferredDelayMs),
        undefined,
        { signal },
      )

      continue
    }

    if (!isReadyJob(job)) {
      throw new Error('Invalid mail owner job')
    }

    if (Date.parse(job.expiresAt) <= Date.now()) {
      // Владелец решает, истёк ли срок окончательно, по своим часам.
      await owner.finish(job.leaseId, false)

      continue
    }

    const content = render(job)
    signal.throwIfAborted()
    let wasDelivered = false

    try {
      await send({
        ...content,
        to: job.recipient,
        messageId: '<' + eventId + '@auction.internal>',
      })
      wasDelivered = true
    } catch {
      // Ответ SMTP может потеряться после того, как провайдер принял письмо.
    }

    await owner.finish(job.leaseId, wasDelivered)

    if (wasDelivered) {
      return 'finished'
    }
  }

  signal.throwIfAborted()
}

export function createOtpHandler(origin: URL, token: string, send: SendMail) {
  return async (event: EventEnvelope, signal: AbortSignal) => {
    if (
      event.type !== rabbitEventTypes.otpSend ||
      event.payload.challengeId !== event.id
    ) {
      return 'unsupported'
    }

    return deliverMail(
      ownerClient(origin, '/internal/mail/otp/' + event.id, token),
      event.id,
      (job) => otpMail(typeof job.code === 'string' ? job.code : ''),
      send,
      signal,
    )
  }
}

export function createNotificationHandler(
  owners: { auctions?: URL; deals?: URL },
  publicOrigin: URL,
  token: string,
  send: SendMail,
) {
  return async (event: EventEnvelope, signal: AbortSignal) => {
    const { source, notificationId } = event.payload

    if (
      event.type !== rabbitEventTypes.notificationSend ||
      (source !== 'auctions' && source !== 'deals') ||
      typeof notificationId !== 'string' ||
      !uuid.test(notificationId)
    ) {
      return 'unsupported'
    }

    const origin = owners[source]

    if (!origin) {
      return 'unsupported'
    }

    return deliverMail(
      ownerClient(
        origin,
        '/internal/mail/notifications/' + notificationId,
        token,
      ),
      event.id,
      (job) => {
        if (
          (job.template !== 'reminder' && job.template !== 'status') ||
          typeof job.path !== 'string'
        ) {
          throw new TypeError('Invalid notification job')
        }

        return notificationMail(job.template, job.path, publicOrigin)
      },
      send,
      signal,
    )
  }
}
