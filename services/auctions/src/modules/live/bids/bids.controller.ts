import type { FastifyReply, FastifyRequest } from 'fastify'
import type { PoolClient } from 'pg'
import { createRequestAccess } from '../../../utils/request-access.js'
import type { createSessionService } from '../../auth/session/session.service.js'
import type { BidIntent, BidParams } from './bids.schemas.js'
import type { createBidsService } from './bids.service.js'

function params({ lotId, bidRequestId }: BidParams) {
  return {
    lotId: lotId.toLowerCase(),
    bidRequestId: bidRequestId.toLowerCase(),
  }
}

export function createBidsController(
  sessions: ReturnType<typeof createSessionService>,
  service: ReturnType<typeof createBidsService>,
  config: { origin: string; secret: string },
) {
  const { getAudience, requireSession, requireWriteProtection } =
    createRequestAccess(sessions, config)

  return {
    async get(request: FastifyRequest<{ Params: BidParams }>) {
      const { actorId } = await getAudience(request, 'owner')

      return service.get(actorId, params(request.params))
    },

    async submit(
      request: FastifyRequest<{ Params: BidParams; Body: BidIntent }>,
      reply: FastifyReply,
    ) {
      async function authorize(client?: PoolClient) {
        const session = await requireSession(request, client)
        requireWriteProtection(request, session)

        return session.userId
      }

      const buyerId = await authorize()
      const { lotId, bidRequestId } = params(request.params)
      const { result, isCreated } = await service.submit(
        {
          buyerId,
          lotId,
          bidRequestId,
          amountMinor: request.body.amountMinor,
          deliveryQuoteId: request.body.deliveryQuoteId.toLowerCase(),
        },
        async (client) => {
          await authorize(client)
        },
      )

      if (isCreated) {
        reply
          .code(201)
          .header(
            'Location',
            `/api/v1/lots/${lotId}/bid-requests/${bidRequestId}`,
          )
      }

      return reply.send(result)
    },
  }
}
