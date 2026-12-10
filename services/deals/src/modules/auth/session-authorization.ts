import { apiErrorCodes } from '@auction/api-client/error-codes'
import {
  actorRoles,
  HttpProblem,
  internalApiErrorCodes,
  requireSessionActor,
  sessionIntrospectionPath,
  type SessionActor,
  type SessionIntent,
} from '@auction/http'
import type { FastifyRequest } from 'fastify'
import { authTiming } from '../../constants/timing.js'

export type AuctionsIdentity = { origin: URL; token: string }

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

function isSessionActor(value: unknown): value is SessionActor {
  if (!value || typeof value !== 'object') {
    return false
  }

  const { userId, roles, hasEditorMfa } = value as Partial<SessionActor>

  return (
    typeof userId === 'string' &&
    uuid.test(userId) &&
    Array.isArray(roles) &&
    roles.length > 0 &&
    roles.every((entry) => actorRoles.includes(entry)) &&
    typeof hasEditorMfa === 'boolean' &&
    hasEditorMfa === roles.includes('editor')
  )
}

function unavailable(): never {
  throw new HttpProblem(
    503,
    apiErrorCodes.serviceUnavailable,
    'Identity service is temporarily unavailable',
  )
}

export function createDealsAuthorization(identity?: AuctionsIdentity) {
  return async (
    request: Pick<FastifyRequest, 'method' | 'headers' | 'log'>,
  ) => {
    const cookie = request.headers.cookie

    if (!cookie) {
      return requireSessionActor<SessionActor>(undefined)
    }

    if (!identity) {
      return unavailable()
    }

    const intent: SessionIntent = ['GET', 'HEAD', 'OPTIONS'].includes(
      request.method,
    )
      ? 'read'
      : 'write'

    const headers = new Headers({
      authorization: 'Bearer ' + identity.token,
      'content-type': 'application/json',
      cookie,
    })

    if (intent === 'write') {
      const { origin, 'x-csrf-token': csrf } = request.headers

      if (origin) {
        headers.set('origin', origin)
      }

      if (typeof csrf === 'string') {
        headers.set('x-csrf-token', csrf)
      }
    }

    const response = await fetch(
      new URL(sessionIntrospectionPath, identity.origin),
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ intent }),
        redirect: 'error',
        signal: AbortSignal.timeout(authTiming.introspectionTimeoutMs),
      },
    ).catch(unavailable)

    if (response.status === 401 || response.status === 403) {
      const problem: unknown = await response.json().catch(unavailable)

      if (!problem || typeof problem !== 'object' || !('code' in problem)) {
        return unavailable()
      }

      if (
        response.status === 401 &&
        problem.code === apiErrorCodes.sessionRequired
      ) {
        return requireSessionActor<SessionActor>(undefined)
      }

      if (response.status === 403 && problem.code === apiErrorCodes.forbidden) {
        throw new HttpProblem(403, apiErrorCodes.forbidden, 'Access denied')
      }

      if (problem.code === internalApiErrorCodes.serviceAuthFailed) {
        request.log.warn(
          { code: internalApiErrorCodes.serviceAuthFailed },
          'Auctions rejected the Deals service credential',
        )
      }
    }

    if (!response.ok) {
      return unavailable()
    }

    const actor: unknown = await response.json().catch(unavailable)

    if (!isSessionActor(actor)) {
      return unavailable()
    }

    return actor
  }
}
