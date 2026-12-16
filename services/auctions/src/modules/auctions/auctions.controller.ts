import type { FastifyReply, FastifyRequest } from 'fastify'
import type { createSessionService } from '../auth/session/session.service.js'
import {
  createRequestAccess,
  type CommandHeaders,
} from '../../utils/request-access.js'
import type {
  AuctionDraft,
  AuctionDraftInput,
  AuctionQuery,
  WithdrawalInput,
} from './auctions.schemas.js'
import { auctionETag, type createAuctionsService } from './auctions.service.js'

type Params = { auctionId: string }
type DraftWrite = { Headers: CommandHeaders; Body: AuctionDraftInput }

function sendDraft(
  reply: FastifyReply,
  draft: AuctionDraft,
  isCreated = false,
) {
  return reply
    .code(isCreated ? 201 : 200)
    .header('ETag', auctionETag(draft.version))
    .send(draft)
}

export function createAuctionsController(
  sessions: ReturnType<typeof createSessionService>,
  service: ReturnType<typeof createAuctionsService>,
  config: { origin: string; secret: string },
) {
  const { getAudience, getWriteContext } = createRequestAccess(sessions, config)

  return {
    async list(
      request: FastifyRequest<{ Querystring: AuctionQuery }>,
      reply: FastifyReply,
    ) {
      const { actorId } = await getAudience(request, 'editor')

      return reply.send(await service.list(actorId, request.query))
    },
    async get(
      request: FastifyRequest<{ Params: Params }>,
      reply: FastifyReply,
    ) {
      await getAudience(request, 'editor')

      return sendDraft(reply, await service.get(request.params.auctionId))
    },
    async create(request: FastifyRequest<DraftWrite>, reply: FastifyReply) {
      const result = await service.save(
        await getWriteContext(request, 'editor'),
        null,
        request.body,
      )

      return sendDraft(reply, result.draft, result.isCreated)
    },
    async replace(
      request: FastifyRequest<DraftWrite & { Params: Params }>,
      reply: FastifyReply,
    ) {
      const result = await service.save(
        await getWriteContext(request, 'editor'),
        request.params.auctionId.toLowerCase(),
        request.body,
      )

      return sendDraft(reply, result.draft)
    },
    async publish(
      request: FastifyRequest<{ Headers: CommandHeaders; Params: Params }>,
      reply: FastifyReply,
    ) {
      const result = await service.publish(
        await getWriteContext(request, 'editor'),
        request.params.auctionId.toLowerCase(),
      )

      return reply.code(result.isCreated ? 201 : 200).send(result.publication)
    },
    async withdraw(
      request: FastifyRequest<{
        Headers: CommandHeaders
        Params: { lotId: string }
        Body: WithdrawalInput
      }>,
      reply: FastifyReply,
    ) {
      const result = await service.withdraw(
        await getWriteContext(request, 'editor'),
        request.params.lotId.toLowerCase(),
        request.body,
      )

      return reply.code(result.isCreated ? 201 : 200).send(result.withdrawal)
    },
  }
}
