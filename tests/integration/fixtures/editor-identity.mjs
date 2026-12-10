import assert from 'node:assert/strict'
import { createLocalEditorAssertion } from '../../../services/auctions/dist/modules/auth/editor/local-identity.js'

const email = process.argv[2]
const secret = process.env.AUCTIONS_LOCAL_IDP_SECRET
const origin = 'http://127.0.0.1:3001'

function login({ assertion, signature }) {
  return fetch(origin + '/internal/auth/editor/session', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-local-idp-signature': signature,
    },
    body: JSON.stringify(assertion),
  })
}

const withoutMfa = await login(createLocalEditorAssertion(secret, email, false))
assert.equal(withoutMfa.status, 403)
const uninvited = await login(
  createLocalEditorAssertion(secret, 'uninvited-' + email, true),
)
assert.equal(uninvited.status, 403)

const proof = createLocalEditorAssertion(secret, email, true)
const invented = await login({ ...proof, signature: 'invalid' })
assert.equal(invented.status, 403)

const responses = await Promise.all([login(proof), login(proof)])
assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 403])
const response = responses.find(({ ok }) => ok)
const { csrfToken, userId, roles } = await response.json()
assert.ok(roles.includes('editor'))
const cookie = response.headers
  .getSetCookie()
  .find((part) => part.startsWith('__Host-auction-session='))
  .split(';')[0]

process.stdout.write(JSON.stringify({ csrfToken, userId, cookie }))
