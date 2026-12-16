import { apiErrorCodes } from '@auction/api-client/error-codes'
import {
  HttpProblem,
  requireActorRole,
  requireSessionActor,
} from '@auction/http'
import type { FastifyRequest } from 'fastify'
import type { PoolClient } from 'pg'
import { createGuestContext } from '../modules/auth/guest-context.js'
import type { Session } from '../modules/auth/session/session.repository.js'
import type { createSessionService } from '../modules/auth/session/session.service.js'
import type { WriteContext } from './commands.js'

type WriteAccess = 'authenticated' | 'seller' | 'editor'
export type CommandHeaders = { 'idempotency-key': string; 'if-match'?: string }

export function createRequestAccess(
  sessions: ReturnType<typeof createSessionService>,
  config: { origin: string; secret: string },
) {
  const guestContext = createGuestContext(config)

  async function requireSession(request: FastifyRequest, client?: PoolClient) {
    return requireSessionActor(
      await sessions.current(request.headers.cookie, client),
    )
  }

  function requireWriteProtection(request: FastifyRequest, session: Session) {
    const csrf = request.headers['x-csrf-token']

    if (
      !guestContext.isAllowedOrigin(request.headers.origin) ||
      !sessions.hasValidCsrf(
        session,
        typeof csrf === 'string' ? csrf : undefined,
      )
    ) {
      throw new HttpProblem(
        403,
        apiErrorCodes.forbidden,
        'A valid origin and CSRF token are required',
      )
    }
  }

  async function getAudience<Scope extends 'owner' | 'editor'>(
    request: FastifyRequest,
    scope: Scope,
  ) {
    const session = await requireSession(request)

    if (scope === 'editor') {
      requireActorRole(sessions.actor(session), 'editor')
    }

    return { actorId: session.userId, scope }
  }

  async function getWriteContext(
    request: FastifyRequest<{ Headers: CommandHeaders }>,
    access: WriteAccess,
  ): Promise<WriteContext> {
    async function authorize(client?: PoolClient) {
      const session = await requireSession(request, client)

      if (access !== 'authenticated') {
        requireActorRole(sessions.actor(session), access)
      }

      requireWriteProtection(request, session)

      return session.userId
    }

    return {
      actorId: await authorize(),
      key: request.headers['idempotency-key'],
      ifMatch: request.headers['if-match'],
      async authorize(client: PoolClient) {
        await authorize(client)
      },
    }
  }

  return {
    requireSession,
    requireWriteProtection,
    getAudience,
    getWriteContext,
  }
}
