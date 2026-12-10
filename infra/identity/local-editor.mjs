import { createLocalEditorAssertion } from '../../services/auctions/dist/modules/auth/editor/local-identity.js'

const email = process.argv[2]
const secret = process.env.AUCTIONS_LOCAL_IDP_SECRET

if (!email || !secret || process.env.NODE_ENV === 'production') {
  throw new Error(
    'Provide an invited email inside the local Auctions container',
  )
}

const { assertion, signature } = createLocalEditorAssertion(secret, email, true)
const response = await fetch(
  'http://127.0.0.1:3001/internal/auth/editor/session',
  {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-local-idp-signature': signature,
    },
    body: JSON.stringify(assertion),
  },
)

if (!response.ok) {
  throw new Error('Local editor login failed with HTTP ' + response.status)
}

for (const cookie of response.headers.getSetCookie()) {
  console.log(cookie)
}
