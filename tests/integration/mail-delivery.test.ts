import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { origin } from '../fixture.js'

const mailOrigin =
  process.env.AUCTION_TEST_MAIL_ORIGIN ?? 'http://127.0.0.1:8025'

function runOtpFixture(id: string, input: string) {
  return execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'sh',
      '-ec',
      'PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" psql -w -X -h 127.0.0.1 -U auctions_owner -d auctions -Atq -v ON_ERROR_STOP=1 -v id="$1"',
      'psql',
      id,
    ],
    { input, encoding: 'utf8', timeout: 10_000 },
  ).trim()
}

async function checkDamagedCode() {
  const id = randomUUID()

  runOtpFixture(
    id,
    `BEGIN;
     INSERT INTO auctions.email_challenges
       (id, guest_id, request_key, email, client_scope, created_at, expires_at, resend_after, code_digest)
     VALUES (:'id', gen_random_uuid(), gen_random_uuid(), :'id' || '@example.test',
       :'id', now(), now() + interval '10 minutes', now(), 'fixture');
     INSERT INTO auctions.email_challenge_outbox (challenge_id, encrypted_code)
     VALUES (:'id', 'damaged');
     INSERT INTO auctions.message_outbox (id, exchange, envelope)
     VALUES (:'id', 'auction.email.otp', jsonb_build_object(
       'id', :'id', 'version', 1, 'type', 'otp.send',
       'occurredAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       'payload', jsonb_build_object('challengeId', :'id')));
     COMMIT;`,
  )

  for (let attempt = 0; attempt < 30; attempt++) {
    const failure = runOtpFixture(
      id,
      `SELECT failure_code FROM auctions.email_challenge_outbox
        WHERE challenge_id = :'id';`,
    )

    if (failure) {
      assert.equal(failure, 'invalid_encrypted_code')

      return
    }

    await delay(100)
  }

  assert.fail('Corrupted OTP was not recorded as permanently failed')
}

async function waitForMail(email: string) {
  const search = new URL('/api/v1/search', mailOrigin)
  search.searchParams.set('query', 'to:' + email)

  for (let attempt = 0; attempt < 100; attempt++) {
    const response = await fetch(search, { signal: AbortSignal.timeout(2_000) })
    assert.equal(response.status, 200)
    const result = (await response.json()) as {
      messages?: Array<{ ID: string }>
    }

    const message = result.messages?.[0]

    if (message) {
      const reading = await fetch(
        new URL('/api/v1/message/' + message.ID, mailOrigin),
      )

      assert.equal(reading.status, 200)

      return reading.json() as Promise<{ Text: string; HTML: string }>
    }

    await delay(100)
  }

  return assert.fail('OTP did not arrive in the test SMTP inbox')
}

test(
  'OTP outbox progresses after a corrupted code, then Mailpit delivers a code that creates a session',
  {
    skip: process.env.AUCTION_TEST_MAIL !== '1',
    timeout: 25_000,
  },
  async () => {
    await checkDamagedCode()

    const page = await fetch(origin)
    const cookie = page.headers.get('set-cookie')?.split(';')[0]
    assert.ok(cookie?.startsWith('auction-guest='))
    await page.body?.cancel()

    const email = randomUUID() + '@example.test'
    const headers = { origin, cookie, 'content-type': 'application/json' }
    const path = origin + '/api/v1/auth/email-challenges'
    const issue = await fetch(path, {
      method: 'POST',
      headers: { ...headers, 'idempotency-key': randomUUID() },
      body: JSON.stringify({ email }),
    })

    assert.equal(issue.status, 202)
    const { id } = (await issue.json()) as { id: string }
    const mail = await waitForMail(email)
    const code = /Ваш код входа: (\d{6})/.exec(mail.Text)?.[1]
    assert.ok(code)
    assert.ok(mail.HTML.includes('<strong>' + code + '</strong>'))

    const confirm = await fetch(path + '/' + id + '/session', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ code }),
    })

    assert.equal(confirm.status, 200)
    assert.ok(
      confirm.headers
        .getSetCookie()
        .some((cookie) => cookie.startsWith('__Host-auction-session=')),
    )

    const privateRoute = await fetch(
      origin + '/internal/mail/otp/' + id + '/claim',
      { method: 'POST' },
    )

    assert.equal(privateRoute.status, 404)
  },
)
