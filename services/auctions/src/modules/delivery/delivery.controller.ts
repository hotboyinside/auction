import type { FastifyReply, FastifyRequest } from 'fastify'
import { defaultPageSize } from '../../constants/pagination.js'
import {
  createRequestAccess,
  type CommandHeaders,
} from '../../utils/request-access.js'
import type { createSessionService } from '../auth/session/session.service.js'
import type {
  CityQuery,
  DeliveryQuoteInput,
  OptionQuery,
} from './delivery.schemas.js'
import type { createDeliveryService } from './delivery.service.js'

type Params = { lotId: string }
type DeliveryService = ReturnType<typeof createDeliveryService>

export function createDeliveryController(service: DeliveryService) {
  return {
    cities(request: FastifyRequest<{ Querystring: CityQuery }>) {
      return service.cities({
        ...request.query,
        limit: Number(request.query.limit ?? defaultPageSize),
      })
    },

    options(
      request: FastifyRequest<{ Params: Params; Querystring: OptionQuery }>,
    ) {
      return service.options(request.params.lotId.toLowerCase(), {
        ...request.query,
        cityId: request.query.cityId.toLowerCase(),
        limit: Number(request.query.limit ?? defaultPageSize),
      })
    },
  }
}

export function createDeliveryQuoteController(
  sessions: ReturnType<typeof createSessionService>,
  service: DeliveryService,
  config: { secret: string; origin: string },
) {
  const { getWriteContext } = createRequestAccess(sessions, config)

  return {
    async create(
      request: FastifyRequest<{
        Params: Params
        Headers: CommandHeaders
        Body: DeliveryQuoteInput
      }>,
      reply: FastifyReply,
    ) {
      const { quote, isCreated } = await service.createQuote(
        await getWriteContext(request, 'authenticated'),
        request.params.lotId.toLowerCase(),
        request.body.pickupPointId.toLowerCase(),
      )

      return reply.code(isCreated ? 201 : 200).send(quote)
    },
  }
}
