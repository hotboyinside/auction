import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import type { FastifyReply, FastifyRequest } from 'fastify'
import {
  createEmailChallengeService,
  type EmailChallengeStore,
} from './email-challenge.service.js'

export type EmailChallengeDependencies = {
  store: EmailChallengeStore
  origin: string
  secret: string
}

type ChallengeRequest = FastifyRequest<{
  Body: { email: string; returnTo?: string }
  Headers: { 'idempotency-key': string }
}>

export function createEmailChallengeController(
  dependencies: EmailChallengeDependencies,
) {
  const service = createEmailChallengeService(dependencies.store, dependencies)

  return {
    async getOrSetGuestCookie(request: FastifyRequest, reply: FastifyReply) {
      const cookie = service.cookieForPage(request.headers.cookie)

      if (cookie) {
        reply.header('Set-Cookie', cookie)
      }

      return reply.code(204).send()
    },

    async requestEmailCode(request: ChallengeRequest, reply: FastifyReply) {
      const guest = service.guestFromCookie(request.headers.cookie)

      if (!guest || !service.isAllowedOrigin(request.headers.origin)) {
        throw new HttpProblem(
          403,
          apiErrorCodes.forbidden,
          'A valid browser context and origin are required',
        )
      }

      const result = await service
        .requestChallenge({
          guestId: guest.id,
          guestExpiresAtMs: guest.expiresAtMs,
          requestKey: request.headers['idempotency-key'],
          email: request.body.email,
          returnTo: request.body.returnTo ?? null,
          clientIp: request.ip,
        })
        .catch(() => {
          throw new HttpProblem(
            503,
            apiErrorCodes.serviceUnavailable,
            'Email challenge is temporarily unavailable',
          )
        })

      if (result.kind === 'guestContextRefreshRequired') {
        reply.header('Set-Cookie', service.newGuestCookie(guest.id))
        throw new HttpProblem(
          403,
          apiErrorCodes.guestContextRefreshRequired,
          'Retry with the refreshed guest cookie',
        )
      }

      if (result.kind === 'conflict') {
        throw new HttpProblem(
          409,
          apiErrorCodes.stateConflict,
          'Idempotency key already used with different data',
        )
      }

      if (result.kind === 'limited') {
        reply.header('Retry-After', result.retryAfter)
        throw new HttpProblem(
          429,
          apiErrorCodes.rateLimited,
          'Too many email challenge requests',
        )
      }

      const { id, expiresAt, resendAfter } = result.challenge

      return reply.code(202).send({
        id,
        expiresAt: expiresAt.toISOString(),
        resendAfter: resendAfter.toISOString(),
      })
    },
  }
}
