import { apiErrorCodes } from '@auction/api-client/error-codes'
import {
  HttpProblem,
  requireActorRole,
  requireSessionActor,
} from '@auction/http'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { PoolClient } from 'pg'
import { createGuestContext } from '../auth/guest-context.js'
import type { createSessionService } from '../auth/session/session.service.js'
import type {
  ReviewInput,
  SellerInput,
  SellerStatus,
} from './seller.repository.js'
import { sellerETag, type createSellerService } from './seller.service.js'

type WriteHeaders = {
  'idempotency-key': string
  'if-match'?: string
  'x-csrf-token'?: string
}
type SellerParams = { sellerId: string }

export function createSellerController(
  sessions: ReturnType<typeof createSessionService>,
  service: ReturnType<typeof createSellerService>,
  config: { origin: string; secret: string },
) {
  const guestContext = createGuestContext(config)

  async function getActor(
    request: FastifyRequest,
    role?: 'editor',
    client?: PoolClient,
  ) {
    const session = requireSessionActor(
      await sessions.current(request.headers.cookie, client),
    )

    const actor = sessions.actor(session)

    if (role) {
      requireActorRole(actor, role)
    }

    return { session, actor }
  }

  async function getWriteContext(
    request: FastifyRequest<{ Headers: WriteHeaders }>,
    role?: 'editor',
  ) {
    async function authorize(client?: PoolClient) {
      const { session, actor } = await getActor(request, role, client)

      if (
        !guestContext.isAllowedOrigin(request.headers.origin) ||
        !sessions.hasValidCsrf(session, request.headers['x-csrf-token'])
      ) {
        throw new HttpProblem(
          403,
          apiErrorCodes.forbidden,
          'A valid origin and CSRF token are required',
        )
      }

      return actor.userId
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
    async getOwn(request: FastifyRequest, reply: FastifyReply) {
      const { actor } = await getActor(request)
      const profile = await service.forOwner(actor.userId)

      return reply.header('ETag', sellerETag(profile.version)).send(profile)
    },

    async replace(
      request: FastifyRequest<{ Headers: WriteHeaders; Body: SellerInput }>,
      reply: FastifyReply,
    ) {
      const context = await getWriteContext(request)
      const result = await service.replace(context, request.body)

      return reply
        .code(result.status)
        .header('ETag', sellerETag(result.profile.version))
        .send(result.profile)
    },

    async list(
      request: FastifyRequest<{
        Querystring: { status?: SellerStatus; cursor?: string; limit?: string }
      }>,
      reply: FastifyReply,
    ) {
      const { actor } = await getActor(request, 'editor')

      return reply.send(await service.list(actor.userId, request.query))
    },

    async getForReview(
      request: FastifyRequest<{ Params: SellerParams }>,
      reply: FastifyReply,
    ) {
      await getActor(request, 'editor')
      const profile = await service.forEditor(request.params.sellerId)

      return reply.header('ETag', sellerETag(profile.version)).send(profile)
    },

    async review(
      request: FastifyRequest<{
        Params: SellerParams
        Headers: WriteHeaders
        Body: ReviewInput
      }>,
      reply: FastifyReply,
    ) {
      const context = await getWriteContext(request, 'editor')
      const result = await service.review(
        context,
        request.params.sellerId.toLowerCase(),
        request.body,
      )

      return reply.code(result.status).send(result.decision)
    },
  }
}
