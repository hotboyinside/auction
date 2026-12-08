import assert from 'node:assert/strict'
import { createDecipheriv, createHmac, randomUUID } from 'node:crypto'
import test from 'node:test'
import { emailChallengeRoutes } from '../../services/auctions/src/routes/email-challenge.routes.js'
import { buildApp } from '../../services/auctions/src/app.js'
import type { EmailChallengeStore } from '../../services/auctions/src/modules/auth/email/email-challenge.service.js'

const origin = 'https://auction.example.test'
const secret = 'email-challenge-unit-test-secret-used-locally'
const path = '/api/v1/auth/email-challenges'
const bootstrap = '/internal/auth/guest-context'

test('email challenge requires a signed guest and origin before issuing one encrypted code', async (context) => {
  let operationCount = 0
  let codeDigest = ''
  let encryptedCode = ''
  const store: EmailChallengeStore = {
    async withRequest(_input, operation) {
      operationCount++

      return operation(
        {
          find: async () => undefined,
          recent: async () => ({
            guestCount: 0,
            emailCount: 0,
            clientCount: 0,
            emailResendAfter: null,
          }),
          insert: async (_challenge, _createdAt, digest) => {
            codeDigest = digest
          },
          enqueue: async (_id, ciphertext) => {
            encryptedCode = ciphertext
          },
        },
        new Date('2026-12-07T10:00:00Z'),
      )
    },
  }

  const app = buildApp()
  app.register(emailChallengeRoutes, { origin, secret, store })
  context.after(() => app.close())
  const guest = await app.inject({ method: 'POST', url: bootstrap })
  const setCookie = String(guest.headers['set-cookie'])
  const cookie = setCookie.split(';')[0]
  assert.equal(guest.statusCode, 204)
  assert.match(setCookie, /HttpOnly; SameSite=Lax;/)
  assert.match(setCookie, /; Secure$/)

  const payload = { email: 'Buyer@example.test', returnTo: '/lots/sample' }
  const key = randomUUID()
  const request = (
    headers: Record<string, string>,
    returnTo = payload.returnTo,
  ) =>
    app.inject({
      method: 'POST',
      url: path,
      headers: { 'idempotency-key': key, ...headers },
      payload: { ...payload, returnTo },
    })

  assert.ok(cookie)
  const repeatedGuest = await app.inject({
    method: 'POST',
    url: bootstrap,
    headers: { cookie },
  })

  assert.equal(repeatedGuest.headers['set-cookie'], undefined)

  for (const headers of [
    { origin },
    { cookie },
    { origin: 'https://other.example.test', cookie },
    { origin, cookie: cookie + 'a' },
  ]) {
    const response = await request(headers)
    assert.equal(response.statusCode, 403)
    assert.equal(response.json().code, 'FORBIDDEN')
  }

  for (const returnTo of [
    '//example.test',
    '/%2fother',
    'https://example.test/',
  ]) {
    assert.equal((await request({ origin, cookie }, returnTo)).statusCode, 400)
  }

  assert.equal(operationCount, 0)
  const accepted = await request({ origin, cookie })
  assert.equal(accepted.statusCode, 202)
  const body = accepted.json()
  assert.deepEqual(Object.keys(body).sort(), ['expiresAt', 'id', 'resendAfter'])
  assert.equal(body.expiresAt, '2026-12-07T10:10:00.000Z')
  assert.equal(body.resendAfter, '2026-12-07T10:01:00.000Z')

  const payloadBytes = Buffer.from(encryptedCode, 'base64url')
  const outboxKey = createHmac('sha256', secret)
    .update('email-otp-outbox-key')
    .digest()

  const decipher = createDecipheriv(
    'aes-256-gcm',
    outboxKey,
    payloadBytes.subarray(0, 12),
  )

  decipher.setAAD(Buffer.from(body.id))
  decipher.setAuthTag(payloadBytes.subarray(12, 28))
  const code = Buffer.concat([
    decipher.update(payloadBytes.subarray(28)),
    decipher.final(),
  ]).toString()

  assert.match(code, /^[0-9]{6}$/)
  assert.equal(
    codeDigest,
    createHmac('sha256', secret)
      .update('email-otp:' + body.id + ':' + code)
      .digest('hex'),
  )
})

test('guest cookie refresh happens before issuing a code that would outlive the cookie', async (context) => {
  let nowMs = Date.parse('2026-12-08T10:00:00Z')
  context.mock.method(Date, 'now', () => nowMs)
  let storedRequests = 0
  let queuedEmails = 0
  const store: EmailChallengeStore = {
    async withRequest(_input, operation) {
      return operation(
        {
          find: async () => undefined,
          recent: async () => ({
            guestCount: 0,
            emailCount: 0,
            clientCount: 0,
            emailResendAfter: null,
          }),
          insert: async () => {
            storedRequests++
          },
          enqueue: async () => {
            queuedEmails++
          },
        },
        new Date(nowMs),
      )
    },
  }

  const app = buildApp()
  context.after(() => app.close())
  app.register(emailChallengeRoutes, { origin, secret, store })

  const openPage = (cookie?: string) =>
    app.inject({
      method: 'POST',
      url: bootstrap,
      headers: cookie ? { cookie } : {},
    })

  const cookieFrom = (value: string | string[] | undefined) => {
    assert.equal(typeof value, 'string')
    const cookie = (value as string).split(';')[0]
    assert.ok(cookie)

    return cookie
  }

  const guestCookie = cookieFrom((await openPage()).headers['set-cookie'])
  const [guestId, expiresAt] = guestCookie.split('.')
  const expiryMs = Number(expiresAt) * 1_000
  const key = randomUUID()
  const request = (cookie: string) =>
    app.inject({
      method: 'POST',
      url: path,
      headers: { origin, cookie, 'idempotency-key': key },
      payload: { email: 'buyer@example.test' },
    })

  nowMs = expiryMs - 1_000

  const pageCookie = cookieFrom(
    (await openPage(guestCookie)).headers['set-cookie'],
  )

  assert.notEqual(pageCookie, guestCookie)
  assert.equal(pageCookie.split('.')[0], guestId)

  const first = await request(guestCookie)
  assert.equal(first.statusCode, 403)
  assert.equal(first.json().code, 'GUEST_CONTEXT_REFRESH_REQUIRED')
  assert.equal(storedRequests, 0)
  assert.equal(queuedEmails, 0)

  // Если ответ с обновлённой cookie потерялся, повтор тоже не создаёт запрос.
  const second = await request(guestCookie)
  assert.equal(second.statusCode, 403)
  assert.equal(storedRequests, 0)
  assert.equal(queuedEmails, 0)

  const refreshedCookie = cookieFrom(second.headers['set-cookie'])
  assert.equal(refreshedCookie.split('.')[0], guestId)
  assert.notEqual(refreshedCookie, guestCookie)
  nowMs = expiryMs + 1_000

  const expired = await request(guestCookie)
  assert.equal(expired.statusCode, 403)
  assert.equal(expired.json().code, 'FORBIDDEN')

  const accepted = await request(refreshedCookie)
  assert.equal(accepted.statusCode, 202)
  assert.ok(
    Date.parse(accepted.json().expiresAt) <=
      Number(refreshedCookie.split('.')[1]) * 1_000,
  )
  assert.equal(storedRequests, 1)
  assert.equal(queuedEmails, 1)
})
