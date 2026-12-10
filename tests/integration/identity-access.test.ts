import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { readFixtureCode } from '../auth-fixture.js'
import { origin } from '../fixture.js'

type TestSession = { cookie: string; userId: string; csrfToken: string }

function updateIdentityFixture(email: string, input: string) {
  execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'sh',
      '-ec',
      'PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" exec psql -w -X -h 127.0.0.1 -U auctions_owner -d auctions -v ON_ERROR_STOP=1 -v email="$1"',
      'psql',
      email,
    ],
    { input, stdio: ['pipe', 'pipe', 'pipe'], timeout: 10_000 },
  )
}

async function loginWithCode(email: string) {
  const page = await fetch(origin)
  const cookie = page.headers.get('set-cookie')?.split(';')[0]
  assert.ok(cookie?.startsWith('auction-guest='))
  await page.body?.cancel()
  const headers = { origin, cookie, 'content-type': 'application/json' }
  const path = origin + '/api/v1/auth/email-challenges'
  const issue = await fetch(path, {
    method: 'POST',
    headers: { ...headers, 'idempotency-key': randomUUID() },
    body: JSON.stringify({ email }),
  })

  assert.equal(issue.status, 202)
  const { id } = (await issue.json()) as { id: string }
  const confirmation = await fetch(path + '/' + id + '/session', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ code: readFixtureCode(id) }),
  })

  assert.equal(confirmation.status, 200)
  const { userId, csrfToken, roles } = (await confirmation.json()) as Omit<
    TestSession,
    'cookie'
  > & { roles: string[] }

  assert.deepEqual(roles, ['buyer'])
  const access = confirmation.headers
    .getSetCookie()
    .find((entry) => entry.startsWith('__Host-auction-session='))
    ?.split(';')[0]

  assert.ok(access)

  return { cookie: access, userId, csrfToken }
}

test(
  'editor MFA, actor ownership and inter-service authorization',
  { timeout: 30_000 },
  async () => {
    const email = randomUUID() + '@example.test'
    updateIdentityFixture(
      email,
      "INSERT INTO auctions.editor_invitations (id, email) VALUES (gen_random_uuid(), :'email');",
    )
    const buyer = await loginWithCode(email)
    const editor = JSON.parse(
      execFileSync(
        'docker',
        [
          'compose',
          'exec',
          '-T',
          'auctions',
          'node',
          'tests/integration/fixtures/editor-identity.mjs',
          email,
        ],
        { encoding: 'utf8', timeout: 10_000 },
      ),
    ) as TestSession

    assert.equal(editor.userId, buyer.userId)
    assert.notEqual(editor.cookie, buyer.cookie)
    const publicInternalRoute = await fetch(
      origin + '/internal/auth/session/introspect',
      { method: 'POST' },
    )

    assert.equal(publicInternalRoute.status, 404)

    const checkDeals = (isRevoked: boolean) =>
      execFileSync(
        'docker',
        [
          'compose',
          'exec',
          '-T',
          'deals',
          'node',
          'tests/integration/fixtures/deals-authorization.mjs',
        ],
        {
          input: JSON.stringify({
            buyer,
            editor,
            publicOrigin: origin,
            isRevoked,
          }),
          stdio: ['pipe', 'pipe', 'pipe'],
          timeout: 10_000,
        },
      )

    checkDeals(false)
    updateIdentityFixture(
      email,
      "UPDATE auctions.editor_invitations SET revoked_at = clock_timestamp() WHERE email = :'email'; UPDATE auctions.accounts SET seller_approved_at = clock_timestamp() WHERE email = :'email';",
    )
    checkDeals(true)

    const session = await fetch(origin + '/api/v1/me/session', {
      headers: { cookie: buyer.cookie },
    })

    assert.equal(session.status, 200)
    assert.deepEqual(((await session.json()) as { roles: string[] }).roles, [
      'buyer',
      'seller',
    ])
  },
)
