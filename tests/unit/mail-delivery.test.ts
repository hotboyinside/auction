import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { rabbitEventTypes } from '../../packages/event-contracts/src/index.js'
import {
  createOtpHandler,
  deliverMail,
} from '../../services/mail-worker/src/delivery.js'
import {
  notificationMail,
  otpMail,
} from '../../services/mail-worker/src/templates.js'

test('SMTP timeout retries the same OTP and Message-ID', async () => {
  const expiry = new Date(Date.now() + 60_000).toISOString()
  const attempts: Array<{ text: string; messageId: string }> = []
  const completions: boolean[] = []
  const eventId = randomUUID()
  const owner = {
    claim: async () => ({
      kind: 'ready',
      leaseId: randomUUID(),
      recipient: 'buyer@example.test',
      expiresAt: expiry,
      code: '042619',
    }),
    finish: async (_leaseId: string, delivered: boolean) => {
      completions.push(delivered)
    },
  }

  const result = await deliverMail(
    owner,
    eventId,
    (job) => otpMail(String(job.code)),
    async (mail) => {
      attempts.push(mail)

      if (attempts.length === 1) {
        throw new Error('test SMTP timeout')
      }
    },
    new AbortController().signal,
  )

  assert.equal(result, 'finished')
  assert.deepEqual(completions, [false, true])
  assert.equal(attempts.length, 2)
  assert.deepEqual(attempts[0], attempts[1])
  assert.match(attempts[1]?.text ?? '', /042619/)
  assert.equal(attempts[1]?.messageId, '<' + eventId + '@auction.internal>')
})

test('RabbitMQ disconnect after SMTP acceptance does not lose the saved result', async (context) => {
  const firstDelivery = new AbortController()
  const id = randomUUID()
  const leaseId = randomUUID()
  const event = {
    id,
    type: rabbitEventTypes.otpSend,
    version: 1,
    occurredAt: new Date().toISOString(),
    payload: { challengeId: id },
  } as const

  let wasDelivered = false
  let sendCount = 0

  context.mock.method(
    globalThis,
    'fetch',
    async (url: URL, options: RequestInit) => {
      assert.ok(options.signal)
      options.signal.throwIfAborted()

      if (options.method === 'PUT') {
        assert.equal(
          url.pathname,
          `/internal/mail/otp/${id}/delivery/${leaseId}`,
        )
        assert.equal(options.body, JSON.stringify({ delivered: true }))
        wasDelivered = true

        return new Response(null, { status: 204 })
      }

      return Response.json(
        wasDelivered
          ? { kind: 'finished' }
          : {
              kind: 'ready',
              leaseId,
              recipient: 'buyer@example.test',
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
              code: '042619',
            },
      )
    },
  )

  const handle = createOtpHandler(
    new URL('http://auctions.example.test'),
    'test-token',
    async () => {
      sendCount++
      firstDelivery.abort()
    },
  )

  assert.equal(await handle(event, firstDelivery.signal), 'finished')
  assert.equal(wasDelivered, true)
  assert.equal(await handle(event, new AbortController().signal), 'finished')
  assert.equal(sendCount, 1)
})

test('expired OTP is skipped and notification links stay on the platform', async () => {
  let wasClaimed = false
  const skipped = await deliverMail(
    {
      async claim() {
        if (wasClaimed) {
          return { kind: 'finished' }
        }

        wasClaimed = true

        return {
          kind: 'ready',
          leaseId: randomUUID(),
          recipient: 'buyer@example.test',
          expiresAt: new Date(Date.now() - 1_000).toISOString(),
        }
      },
      finish: async (_leaseId, delivered) => assert.equal(delivered, false),
    },
    randomUUID(),
    () => assert.fail('Expired mail must not render'),
    async () => assert.fail('Expired mail must not be sent'),
    new AbortController().signal,
  )

  assert.equal(skipped, 'finished')
  const origin = new URL('https://auction.example.test')
  const reminder = notificationMail(
    'reminder',
    '/auctions/example?a=1&b=2',
    origin,
  )

  assert.match(reminder.html, /a=1&amp;b=2/)
  assert.throws(
    () => notificationMail('status', '//other.example.test', origin),
    /Invalid notification link/,
  )
})

test('an occupied notification pipeline does not delay a separate OTP send', async () => {
  const releaseNotification = Promise.withResolvers()
  const notificationStarted = Promise.withResolvers()
  const owner = {
    claim: async () => ({
      kind: 'ready',
      leaseId: randomUUID(),
      recipient: 'buyer@example.test',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }),
    finish: async () => {},
  }

  const signal = new AbortController().signal
  const notification = deliverMail(
    owner,
    randomUUID(),
    () =>
      notificationMail(
        'reminder',
        '/auctions/sample',
        new URL('https://auction.example.test'),
      ),
    async () => {
      notificationStarted.resolve()
      await releaseNotification.promise
    },
    signal,
  )

  try {
    await notificationStarted.promise
    assert.equal(
      await deliverMail(
        owner,
        randomUUID(),
        () => otpMail('432109'),
        async () => {},
        signal,
      ),
      'finished',
    )
  } finally {
    releaseNotification.resolve()
    await notification
  }
})
