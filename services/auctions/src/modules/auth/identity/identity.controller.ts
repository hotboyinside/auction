import { apiErrorCodes } from '@auction/api-client/error-codes'
import {
  HttpProblem,
  internalApiErrorCodes,
  requireSessionActor,
  type SessionIntent,
} from '@auction/http'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { createRequestAccess } from '../../../utils/request-access.js'
import {
  verifyLocalEditorAssertion,
  type LocalEditorAssertion,
} from '../editor/local-identity.js'
import type { SessionRepository } from '../session/session.repository.js'
import { createSessionService } from '../session/session.service.js'
import { equalCredentials } from '../utils/credentials.js'

export type IdentityOptions = {
  origin: string
  secret: string
  dealsToken?: string
  localEditorSecret?: string
}

type IntrospectionRequest = FastifyRequest<{ Body: { intent: SessionIntent } }>
type EditorSessionRequest = FastifyRequest<{ Body: LocalEditorAssertion }>

function unavailable(): never {
  throw new HttpProblem(
    503,
    apiErrorCodes.serviceUnavailable,
    'Identity service is temporarily unavailable',
  )
}

export function createIdentityController(
  repository: SessionRepository,
  { origin, secret, dealsToken, localEditorSecret }: IdentityOptions,
) {
  const service = createSessionService(repository, secret)
  const { requireWriteProtection } = createRequestAccess(service, {
    origin,
    secret,
  })

  return {
    async authenticateService(request: FastifyRequest) {
      if (
        !dealsToken ||
        !equalCredentials(
          request.headers.authorization ?? '',
          'Bearer ' + dealsToken,
        )
      ) {
        throw new HttpProblem(
          403,
          internalApiErrorCodes.serviceAuthFailed,
          'Service authentication failed',
        )
      }
    },

    async introspect(request: IntrospectionRequest) {
      const session = requireSessionActor(
        await service.current(request.headers.cookie).catch(unavailable),
      )

      if (request.body.intent === 'write') {
        requireWriteProtection(request, session)
      }

      return service.actor(session)
    },

    async issueEditorSession(
      request: EditorSessionRequest,
      reply: FastifyReply,
    ) {
      const signature = request.headers['x-local-idp-signature']

      if (
        !localEditorSecret ||
        !verifyLocalEditorAssertion(
          localEditorSecret,
          request.body,
          typeof signature === 'string' ? signature : undefined,
        )
      ) {
        throw new HttpProblem(
          403,
          apiErrorCodes.forbidden,
          'A verified editor identity is required',
        )
      }

      const { id, email, expiresAtMs } = request.body
      const result = await service
        .issueEditorSession(email.toLowerCase(), id, expiresAtMs)
        .catch(unavailable)

      if (!result) {
        throw new HttpProblem(
          403,
          apiErrorCodes.forbidden,
          'Editor access is unavailable',
        )
      }

      return reply.header('Set-Cookie', result.cookies).send(result.session)
    },
  }
}
