import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { createGuestContext } from '../guest-context.js'
import type { SessionRepository } from './session.repository.js'
import { createSessionService } from './session.service.js'

type ConfirmationRequest = FastifyRequest<{
  Params: { challengeId: string }
  Body: { code: string }
}>

type LogoutRequest = FastifyRequest<{
  Headers: { 'x-csrf-token'?: string }
}>

function unavailable(): never {
  throw new HttpProblem(
    503,
    apiErrorCodes.serviceUnavailable,
    'Session service is temporarily unavailable',
  )
}

export function createSessionController(
  repository: SessionRepository,
  config: { origin: string; secret: string },
) {
  const guestContext = createGuestContext(config)
  const service = createSessionService(repository, config.secret)

  return {
    async confirm(request: ConfirmationRequest, reply: FastifyReply) {
      const guest = guestContext.guestFromCookie(request.headers.cookie)

      if (!guest || !guestContext.isAllowedOrigin(request.headers.origin)) {
        throw new HttpProblem(
          403,
          apiErrorCodes.forbidden,
          'A valid browser context and origin are required',
        )
      }

      const result = await service
        .confirm(request.params.challengeId, guest.id, request.body.code)
        .catch(unavailable)

      switch (result.kind) {
        case 'missing':
          throw new HttpProblem(
            404,
            apiErrorCodes.notFound,
            'Challenge not found',
          )
        case 'expired':
          throw new HttpProblem(
            410,
            apiErrorCodes.challengeExpired,
            'Challenge is no longer available',
          )
        case 'invalid':
          throw new HttpProblem(
            422,
            apiErrorCodes.validationFailed,
            'The code is incorrect',
          )
        case 'limited':
          reply.header('Retry-After', result.retryAfter)
          throw new HttpProblem(
            429,
            apiErrorCodes.rateLimited,
            'Too many code verification attempts',
          )
        case 'confirmed':
          return reply.header('Set-Cookie', result.cookies).send(result.session)
      }
    },
    async current(request: FastifyRequest, reply: FastifyReply) {
      const session = await service
        .current(request.headers.cookie)
        .catch(unavailable)

      if (!session) {
        throw new HttpProblem(
          401,
          apiErrorCodes.sessionRequired,
          'An active session is required',
        )
      }

      return reply.send(service.view(session, null))
    },
    async refresh(request: FastifyRequest, reply: FastifyReply) {
      if (!guestContext.isAllowedOrigin(request.headers.origin)) {
        throw new HttpProblem(
          403,
          apiErrorCodes.forbidden,
          'A valid origin is required',
        )
      }

      const result = await service
        .refresh(request.headers.cookie)
        .catch(unavailable)

      if (!result) {
        throw new HttpProblem(
          401,
          apiErrorCodes.sessionRequired,
          'An active session is required',
        )
      }

      return reply.header('Set-Cookie', result.cookies).send(result.session)
    },
    async end(request: LogoutRequest, reply: FastifyReply) {
      const session = await service
        .currentForLogout(request.headers.cookie)
        .catch(unavailable)

      if (session) {
        if (
          !guestContext.isAllowedOrigin(request.headers.origin) ||
          !(await service
            .end(session, request.headers['x-csrf-token'])
            .catch(unavailable))
        ) {
          throw new HttpProblem(
            403,
            apiErrorCodes.forbidden,
            'A valid origin and CSRF token are required',
          )
        }
      }

      return reply.header('Set-Cookie', service.expiredCookies).code(204).send()
    },
  }
}
