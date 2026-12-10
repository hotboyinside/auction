import { randomUUID } from 'node:crypto'
import { localIdentityTiming } from '../../../constants/timing.js'
import { equalCredentials, hmac } from '../utils/credentials.js'

export type LocalEditorAssertion = {
  id: string
  email: string
  hasMfa: boolean
  expiresAtMs: number
}

function signAssertion(secret: string, assertion: LocalEditorAssertion) {
  const { id, email, hasMfa, expiresAtMs } = assertion

  return hmac(
    secret,
    'local-editor-identity:' + JSON.stringify([id, email, hasMfa, expiresAtMs]),
  ).toString('base64url')
}

export function createLocalEditorAssertion(
  secret: string,
  email: string,
  hasMfa: boolean,
) {
  const assertion = {
    id: randomUUID(),
    email,
    hasMfa,
    expiresAtMs: Date.now() + localIdentityTiming.assertionLifetimeMs,
  }

  return { assertion, signature: signAssertion(secret, assertion) }
}

export function verifyLocalEditorAssertion(
  secret: string,
  assertion: LocalEditorAssertion,
  signature: string | undefined,
) {
  return (
    assertion.hasMfa &&
    typeof signature === 'string' &&
    equalCredentials(signature, signAssertion(secret, assertion))
  )
}
