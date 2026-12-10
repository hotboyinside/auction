import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  internalApiErrorCodes,
  requireActorRole,
  requireResourceOwner,
  sessionIntrospectionPath,
} from '../../../packages/http/dist/index.js'
import { buildApp } from '../../../services/deals/dist/app.js'
import { readConfig } from '../../../services/deals/dist/config.js'

const { buyer, editor, publicOrigin, isRevoked } = JSON.parse(
  readFileSync(0, 'utf8'),
)
const { identity } = readConfig()
assert.ok(identity)

async function fixture(configuration, verify) {
  const app = buildApp({ identity: configuration })

  app.get('/owner/:id', async (request) => {
    const actor = await app.authorizeSession(request)
    requireResourceOwner(actor, request.params.id)

    return { userId: actor.userId, roles: actor.roles }
  })
  app.post('/editor', async (request) => {
    const actor = await app.authorizeSession(request)
    requireActorRole(actor, 'editor')

    return { userId: actor.userId }
  })

  try {
    await verify(app)
  } finally {
    await app.close()
  }
}

await fixture(identity, async (app) => {
  const ownerUrl = '/owner/' + buyer.userId
  const buyerHeaders = {
    cookie: buyer.cookie,
    'x-user-role': 'editor',
    'x-editor-mfa': 'true',
  }
  const editorHeaders = {
    cookie: editor.cookie,
    origin: publicOrigin,
    'x-csrf-token': editor.csrfToken,
  }

  assert.equal((await app.inject(ownerUrl)).statusCode, 401)
  const invalidSession = await app.inject({
    url: ownerUrl,
    headers: { cookie: '__Host-auction-session=invalid-fixture' },
  })
  assert.equal(invalidSession.statusCode, 401)
  assert.equal(invalidSession.json().code, 'SESSION_REQUIRED')
  assert.equal(
    (await app.inject({ url: ownerUrl, headers: buyerHeaders })).statusCode,
    200,
  )
  assert.equal(
    (await app.inject({ url: '/owner/someone-else', headers: buyerHeaders }))
      .statusCode,
    404,
  )
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/editor',
        headers: {
          ...buyerHeaders,
          origin: publicOrigin,
          'x-csrf-token': buyer.csrfToken,
        },
      })
    ).statusCode,
    403,
  )
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/editor',
        headers: { ...editorHeaders, origin: 'https://other.example.test' },
      })
    ).statusCode,
    403,
  )
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/editor',
        headers: { ...editorHeaders, 'x-csrf-token': 'invalid' },
      })
    ).statusCode,
    403,
  )
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/editor',
        headers: editorHeaders,
      })
    ).statusCode,
    isRevoked ? 403 : 200,
  )
})

if (!isRevoked) {
  await fixture(
    { ...identity, origin: new URL('http://127.0.0.1:1') },
    async (app) => {
      const unavailable = await app.inject({
        url: '/owner/' + buyer.userId,
        headers: { cookie: buyer.cookie },
      })
      assert.equal(unavailable.statusCode, 503)
      assert.equal(unavailable.json().code, 'SERVICE_UNAVAILABLE')
    },
  )
  const invalidToken = 'wrong-service-credential-for-testing'
  const unauthorizedService = await fetch(
    new URL(sessionIntrospectionPath, identity.origin),
    {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + invalidToken,
        'content-type': 'application/json',
        cookie: buyer.cookie,
      },
      body: JSON.stringify({ intent: 'read' }),
    },
  )
  assert.equal(unauthorizedService.status, 403)
  assert.equal(
    (await unauthorizedService.json()).code,
    internalApiErrorCodes.serviceAuthFailed,
  )

  await fixture({ ...identity, token: invalidToken }, async (app) => {
    const invalid = await app.inject({
      url: '/owner/' + buyer.userId,
      headers: { cookie: buyer.cookie },
    })
    assert.equal(invalid.statusCode, 503)
    assert.equal(invalid.json().code, 'SERVICE_UNAVAILABLE')
  })
}
