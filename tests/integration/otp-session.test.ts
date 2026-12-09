import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import test from 'node:test'
import { expireFixture, readFixtureCode } from '../auth-fixture.js'
import { origin } from '../fixture.js'

const challenges = origin + '/api/v1/auth/email-challenges'
const me = origin + '/api/v1/me/session'
const accessCookie = '__Host-auction-session'
const refreshCookie = '__Secure-auction-refresh'

function readSessionCookie(response: Response, name: string) {
  const cookie = response.headers
    .getSetCookie()
    .find((part) => part.startsWith(name + '='))

  assert.ok(cookie)

  return cookie
}

function cookiePair(header: string) {
  const [pair] = header.split(';')
  assert.ok(pair)

  return pair
}

function refresh(cookie?: string, requestOrigin = origin) {
  const headers = new Headers({ origin: requestOrigin })

  if (cookie) {
    headers.set('cookie', cookie)
  }

  return fetch(me, { method: 'POST', headers })
}

function updateTokenFixture(challengeId: string, sql: string, digest = '') {
  execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'sh',
      '-ec',
      'PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" psql -w -X -h 127.0.0.1 -U auctions_owner -d auctions -v ON_ERROR_STOP=1 -v id="$1" -v digest="$2"',
      'psql',
      challengeId,
      digest,
    ],
    { input: sql, stdio: ['pipe', 'pipe', 'pipe'], timeout: 10_000 },
  )
}

async function openGuest() {
  const page = await fetch(origin)
  const cookie = page.headers.get('set-cookie')?.split(';')[0]
  assert.ok(cookie?.startsWith('auction-guest='))
  await page.body?.cancel()

  return cookie
}

async function createChallenge(cookie: string) {
  const response = await fetch(challenges, {
    method: 'POST',
    headers: {
      origin,
      cookie,
      'content-type': 'application/json',
      'idempotency-key': randomUUID(),
    },
    body: JSON.stringify({
      email: randomUUID() + '@example.test',
      returnTo: '/lots/example',
    }),
  })

  assert.equal(response.status, 202)
  const { id } = (await response.json()) as { id: string }

  return { id, code: readFixtureCode(id) }
}

function verify(
  id: string,
  guest: string,
  code: string,
  requestOrigin = origin,
) {
  return fetch(challenges + '/' + id + '/session', {
    method: 'PUT',
    headers: {
      origin: requestOrigin,
      cookie: guest,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ code }),
  })
}

test('OTP confirmation serializes concurrent requests and never restores a revoked session', async () => {
  const guest = await openGuest()
  const otherGuest = await openGuest()
  const { id, code } = await createChallenge(guest)
  assert.equal((await verify(id, otherGuest, code)).status, 404)
  assert.equal(
    (await verify(id, guest, code, 'https://other.example.test')).status,
    403,
  )

  const [first, repeated] = await Promise.all([
    verify(id, guest, code),
    verify(id, guest, code),
  ])

  assert.equal(first.status, 200)
  assert.equal(repeated.status, 200)
  const cookieHeader = readSessionCookie(first, accessCookie)
  const refreshHeader = readSessionCookie(first, refreshCookie)
  assert.match(
    cookieHeader,
    /^__Host-auction-session=.*; Path=\/; HttpOnly; Secure; SameSite=Lax;/,
  )
  assert.match(
    refreshHeader,
    /^__Secure-auction-refresh=.*; Path=\/api\/v1\/me\/session; HttpOnly; Secure; SameSite=Lax;/,
  )
  assert.deepEqual(
    first.headers.getSetCookie(),
    repeated.headers.getSetCookie(),
  )
  const session = await first.json()
  assert.deepEqual(await repeated.json(), session)
  assert.deepEqual(session.roles, ['buyer'])
  assert.equal(session.returnTo, '/lots/example')

  const cookie = cookiePair(cookieHeader)
  const current = await fetch(me, { headers: { cookie } })
  assert.equal(current.status, 200)
  assert.match(current.headers.get('cache-control') ?? '', /private, no-store/)
  assert.deepEqual(await current.json(), { ...session, returnTo: null })

  // Logout can use the refresh cookie when the browser no longer has access.
  const end = (csrf: string, requestOrigin = origin) =>
    fetch(me, {
      method: 'DELETE',
      headers: {
        origin: requestOrigin,
        cookie: cookiePair(refreshHeader),
        'x-csrf-token': csrf,
      },
    })

  assert.equal((await end('wrong')).status, 403)
  assert.equal(
    (await end(session.csrfToken, 'https://other.example.test')).status,
    403,
  )
  const ended = await end(session.csrfToken)
  assert.equal(ended.status, 204)
  assert.match(readSessionCookie(ended, accessCookie), /Max-Age=0/)
  assert.match(
    readSessionCookie(ended, refreshCookie),
    /Path=\/api\/v1\/me\/session;.*Max-Age=0/,
  )
  assert.equal((await end(session.csrfToken)).status, 204)
  assert.equal((await fetch(me, { headers: { cookie } })).status, 401)
  const staleReplay = await verify(id, guest, code)
  assert.equal(staleReplay.status, 410)
  assert.equal(staleReplay.headers.get('set-cookie'), null)
})

test('OTP rejects expired challenges and persists the verification limit', async () => {
  const guest = await openGuest()
  const { id, code } = await createChallenge(guest)
  const wrongCode = code === '000000' ? '000001' : '000000'

  const attempts = await Promise.all(
    Array.from({ length: 5 }, () => verify(id, guest, wrongCode)),
  )

  assert.deepEqual(
    attempts.map(({ status }) => status),
    Array(5).fill(422),
  )
  const locked = await verify(id, guest, code)
  assert.equal(locked.status, 429)
  assert.ok(Number(locked.headers.get('retry-after')) > 0)

  expireFixture('email_challenges', id)
  assert.equal((await verify(id, guest, code)).status, 410)
})

test('expired sessions cannot be used or reissued by a valid challenge', async () => {
  const guest = await openGuest()
  const { id, code } = await createChallenge(guest)
  const confirmed = await verify(id, guest, code)
  assert.equal(confirmed.status, 200)
  const cookie = cookiePair(readSessionCookie(confirmed, accessCookie))

  expireFixture('sessions', id)
  assert.equal((await fetch(me, { headers: { cookie } })).status, 401)
  const refreshAfterDeadline = await refresh(
    cookiePair(readSessionCookie(confirmed, refreshCookie)),
  )

  assert.equal(refreshAfterDeadline.status, 401)
  const replay = await verify(id, guest, code)
  assert.equal(replay.status, 410)
  assert.equal(replay.headers.get('set-cookie'), null)
})

test('refresh restores access after only the access token expires', async () => {
  const guest = await openGuest()
  const { id, code } = await createChallenge(guest)
  const signedIn = await verify(id, guest, code)
  assert.equal(signedIn.status, 200)
  const original = await signedIn.json()
  const oldAccess = cookiePair(readSessionCookie(signedIn, accessCookie))
  const refreshHeader = readSessionCookie(signedIn, refreshCookie)

  updateTokenFixture(
    id,
    `UPDATE auctions.session_tokens SET access_expires_at = clock_timestamp() - interval '1 second'
      WHERE session_id = (SELECT session_id FROM auctions.email_challenges WHERE id = :'id');`,
  )

  const expiredAccess = await fetch(me, { headers: { cookie: oldAccess } })
  assert.equal(expiredAccess.status, 401)
  assert.equal((await expiredAccess.json()).code, 'SESSION_REQUIRED')

  const restored = await refresh(cookiePair(refreshHeader))
  assert.equal(restored.status, 200)
  assert.deepEqual(await restored.json(), { ...original, returnTo: null })
  assert.equal(
    readSessionCookie(restored, refreshCookie).split('; Expires=')[1],
    refreshHeader.split('; Expires=')[1],
  )
  const freshAccess = cookiePair(readSessionCookie(restored, accessCookie))
  assert.notEqual(freshAccess, oldAccess)
  assert.equal(
    (await fetch(me, { headers: { cookie: freshAccess } })).status,
    200,
  )
  assert.equal(
    (await fetch(me, { headers: { cookie: oldAccess } })).status,
    401,
  )
})

test('refresh rotates once across simultaneous requests and revokes late replay', async () => {
  const guest = await openGuest()
  const { id, code } = await createChallenge(guest)
  const confirmed = await verify(id, guest, code)
  assert.equal(confirmed.status, 200)
  const original = await confirmed.json()
  const initialAccess = cookiePair(readSessionCookie(confirmed, accessCookie))
  const initialRefreshHeader = readSessionCookie(confirmed, refreshCookie)
  const initialRefresh = cookiePair(initialRefreshHeader)
  const expires = (header: string) =>
    Date.parse(header.split('; Expires=')[1] ?? '')

  const deadline = expires(initialRefreshHeader)
  const accessDeadline = expires(readSessionCookie(confirmed, accessCookie))
  assert.equal(deadline - accessDeadline, (7 * 24 * 60 - 15) * 60_000)
  assert.equal((await refresh()).status, 401)
  assert.equal(
    (await refresh(initialRefresh, 'https://other.example.test')).status,
    403,
  )

  const [first, repeated] = await Promise.all([
    refresh(initialRefresh),
    refresh(initialRefresh),
  ])

  assert.equal(first.status, 200)
  assert.equal(repeated.status, 200)
  assert.deepEqual(
    first.headers.getSetCookie(),
    repeated.headers.getSetCookie(),
  )
  assert.deepEqual(await first.json(), { ...original, returnTo: null })
  assert.equal(expires(readSessionCookie(first, refreshCookie)), deadline)
  const nextAccess = cookiePair(readSessionCookie(first, accessCookie))
  const nextRefresh = cookiePair(readSessionCookie(first, refreshCookie))
  assert.notEqual(initialAccess, nextAccess)
  assert.notEqual(initialRefresh, nextRefresh)
  const overlapping = await refresh(nextRefresh)
  assert.equal(overlapping.status, 200)
  assert.deepEqual(
    overlapping.headers.getSetCookie(),
    first.headers.getSetCookie(),
  )
  const otpReplay = await verify(id, guest, code)
  assert.equal(otpReplay.status, 200)
  assert.deepEqual(
    otpReplay.headers.getSetCookie(),
    first.headers.getSetCookie(),
  )
  assert.equal(
    (await fetch(me, { headers: { cookie: initialAccess } })).status,
    200,
  )
  assert.equal(
    (await fetch(me, { headers: { cookie: nextAccess } })).status,
    200,
  )

  updateTokenFixture(
    id,
    `
    UPDATE auctions.session_tokens SET refresh_used_at = clock_timestamp() - interval '31 seconds'
      WHERE session_id = (SELECT session_id FROM auctions.email_challenges WHERE id = :'id')
        AND refresh_used_at IS NOT NULL;
  `,
  )
  const stale = await refresh(initialRefresh)
  assert.equal(stale.status, 401)
  assert.equal((await stale.json()).code, 'SESSION_REQUIRED')
  assert.equal((await refresh(nextRefresh)).status, 401)
  assert.equal(
    (await fetch(me, { headers: { cookie: initialAccess } })).status,
    401,
  )
  assert.equal(
    (await fetch(me, { headers: { cookie: nextAccess } })).status,
    401,
  )
  assert.equal((await verify(id, guest, code)).status, 410)
})

test('legacy sessions stay readable and revocable without refresh', async () => {
  const guest = await openGuest()
  const { id, code } = await createChallenge(guest)
  assert.equal((await verify(id, guest, code)).status, 200)
  const token = randomBytes(32).toString('base64url')
  updateTokenFixture(
    id,
    `
    DELETE FROM auctions.session_tokens
      WHERE session_id = (SELECT session_id FROM auctions.email_challenges WHERE id = :'id');
    UPDATE auctions.sessions SET token_digest = :'digest'
      WHERE id = (SELECT session_id FROM auctions.email_challenges WHERE id = :'id');
  `,
    createHash('sha256').update(token).digest('hex'),
  )
  const replay = await verify(id, guest, code)
  assert.equal(replay.status, 200)
  assert.match(
    readSessionCookie(replay, refreshCookie),
    /Path=\/api\/v1\/me\/session;.*Max-Age=0/,
  )

  const cookie = accessCookie + '=' + token
  const current = await fetch(me, { headers: { cookie } })
  assert.equal(current.status, 200)
  assert.equal((await refresh(cookie)).status, 401)
  const session = await current.json()
  const ended = await fetch(me, {
    method: 'DELETE',
    headers: { origin, cookie, 'x-csrf-token': session.csrfToken },
  })

  assert.equal(ended.status, 204)
  assert.equal((await fetch(me, { headers: { cookie } })).status, 401)
})
