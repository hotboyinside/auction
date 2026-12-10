import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import {
  loginAsEditor,
  loginWithCode,
  updateIdentityFixture,
} from '../auth-fixture.js'
import { origin } from '../fixture.js'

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
    const editor = loginAsEditor(email)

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
