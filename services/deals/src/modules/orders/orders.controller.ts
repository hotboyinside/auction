import {
  equalCredentials,
  HttpProblem,
  internalApiErrorCodes,
} from '@auction/http'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type {
  FulfillmentContact,
  ListQuery,
  LookupInput,
  OrderView,
} from './orders.schemas.js'
import { orderETag, type createOrdersService } from './orders.service.js'

type Params = { orderId: string }
type ContactRequest = FastifyRequest<{
  Params: Params
  Headers: { 'idempotency-key': string; 'if-match'?: string }
  Body: FulfillmentContact
}>

function sendOrder(reply: FastifyReply, view: OrderView) {
  return reply.header('ETag', orderETag(view)).send(view)
}

export function createOrdersController(
  service: ReturnType<typeof createOrdersService>,
  lookupToken: string,
) {
  const credential = 'Bearer ' + lookupToken

  return {
    async list(
      request: FastifyRequest<{ Querystring: ListQuery }>,
      reply: FastifyReply,
    ) {
      const actor = await request.server.authorizeSession(request)

      return reply.send(await service.list(actor, request.query))
    },
    async get(
      request: FastifyRequest<{
        Params: Params
        Querystring: { perspective?: OrderView['view'] }
      }>,
      reply: FastifyReply,
    ) {
      const actor = await request.server.authorizeSession(request)
      const view = await service.get(
        actor,
        request.params.orderId,
        request.query.perspective,
      )

      return sendOrder(reply, view)
    },
    async setContact(request: ContactRequest, reply: FastifyReply) {
      const view = await service.setContact({
        authorize: () => request.server.authorizeSession(request),
        orderId: request.params.orderId,
        key: request.headers['idempotency-key'],
        ifMatch: request.headers['if-match'],
        body: request.body,
      })

      return sendOrder(reply, view)
    },
    async authenticateService(request: FastifyRequest) {
      if (!equalCredentials(request.headers.authorization ?? '', credential)) {
        throw new HttpProblem(
          403,
          internalApiErrorCodes.serviceAuthFailed,
          'Service authentication failed',
        )
      }
    },
    async lookup(
      request: FastifyRequest<{ Body: LookupInput }>,
      reply: FastifyReply,
    ) {
      return reply.send(await service.lookup(request.body))
    },
  }
}
