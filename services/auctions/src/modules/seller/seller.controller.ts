import type { FastifyReply, FastifyRequest } from 'fastify'
import {
  createRequestAccess,
  type CommandHeaders,
} from '../../utils/request-access.js'
import type { createSessionService } from '../auth/session/session.service.js'
import type {
  ReviewInput,
  SellerInput,
  SellerStatus,
} from './seller.repository.js'
import { sellerETag, type createSellerService } from './seller.service.js'

type SellerParams = { sellerId: string }

export function createSellerController(
  sessions: ReturnType<typeof createSessionService>,
  service: ReturnType<typeof createSellerService>,
  config: { origin: string; secret: string },
) {
  const { getAudience, getWriteContext } = createRequestAccess(sessions, config)

  return {
    async getOwn(request: FastifyRequest, reply: FastifyReply) {
      const { actorId } = await getAudience(request, 'owner')
      const profile = await service.forOwner(actorId)

      return reply.header('ETag', sellerETag(profile.version)).send(profile)
    },

    async replace(
      request: FastifyRequest<{ Headers: CommandHeaders; Body: SellerInput }>,
      reply: FastifyReply,
    ) {
      const context = await getWriteContext(request, 'authenticated')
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
      const { actorId } = await getAudience(request, 'editor')

      return reply.send(await service.list(actorId, request.query))
    },

    async getForReview(
      request: FastifyRequest<{ Params: SellerParams }>,
      reply: FastifyReply,
    ) {
      await getAudience(request, 'editor')
      const profile = await service.forEditor(request.params.sellerId)

      return reply.header('ETag', sellerETag(profile.version)).send(profile)
    },

    async review(
      request: FastifyRequest<{
        Params: SellerParams
        Headers: CommandHeaders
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
