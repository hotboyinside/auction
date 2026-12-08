import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

const origin = process.env.AUCTION_TEST_ORIGIN ?? 'http://127.0.0.1:8080'
const authUrl = origin + '/api/v1/auth/email-challenges'

test('first lot HTML bootstraps a guest and concurrent OTP retries enqueue one record', async () => {
  const lotPath = '/lots/' + randomUUID()
  const page = await fetch(origin + lotPath, {
    headers: { Accept: 'text/html' },
  })

  assert.match(page.headers.get('content-type') ?? '', /^text\/html/)
  const setCookie = page.headers.get('set-cookie') ?? ''
  assert.match(setCookie, /^auction-guest=/)
  assert.match(setCookie, /HttpOnly/)
  assert.match(page.headers.get('cache-control') ?? '', /no-store/)
  const cookie = setCookie.split(';')[0]
  assert.ok(cookie)
  await page.body?.cancel()

  const email = randomUUID() + '@example.test'
  const key = randomUUID()
  const payload = { email, returnTo: lotPath }
  const post = (
    idempotencyKey: string,
    data = payload,
    headers: Record<string, string> = { cookie, origin },
  ) =>
    fetch(authUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': idempotencyKey,
        ...headers,
      },
      body: JSON.stringify(data),
    })

  assert.equal((await post(key, payload, { origin })).status, 403)
  assert.equal(
    (await post(key, payload, { cookie, origin: 'https://other.example.test' }))
      .status,
    403,
  )
  assert.equal(
    (await fetch(origin + '/internal/auth/guest-context', { method: 'POST' }))
      .status,
    404,
  )

  const responses = await Promise.all([post(key), post(key)])
  assert.deepEqual(
    responses.map(({ status }) => status),
    [202, 202],
  )
  const [first, repeated] = await Promise.all(
    responses.map((response) => response.json()),
  )

  assert.deepEqual(first, repeated)
  assert.equal((await post(key, { ...payload, returnTo: '/' })).status, 409)

  const limited = await post(randomUUID())
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('retry-after')) > 0)

  const reloaded = await fetch(origin + lotPath, {
    headers: { cookie, Accept: 'text/html' },
  })

  assert.equal(reloaded.headers.get('set-cookie'), null)
  await reloaded.body?.cancel()
  assert.deepEqual(await (await post(key)).json(), first)

  const stored = execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'sh',
      '-ec',
      'PGPASSWORD="$AUCTION_DB_APP_PASSWORD" psql -w -X -h 127.0.0.1 -U auctions_app -d auctions -At -v id="$1"',
      'psql',
      first.id,
    ],
    {
      input: `SELECT count(*) FROM auctions.email_challenges WHERE id = :'id';
SELECT count(*) FROM auctions.email_challenge_outbox WHERE challenge_id = :'id';`,
      encoding: 'utf8',
      timeout: 8000,
    },
  )

  assert.deepEqual(stored.trim().split('\n'), ['1', '1'])
})
