import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem, type JsonSchemaToTsProvider } from '@auction/http'
import { isPostgresUnavailable } from '@auction/postgres'
import type { FastifyPluginAsync } from 'fastify'
import { createSessionRepository } from '../modules/auth/session/session.repository.js'
import { createSessionService } from '../modules/auth/session/session.service.js'
import { lotParams } from '../modules/catalog/catalog.schemas.js'
import {
  createOrderLookup,
  type OrderLookupConfig,
} from '../modules/live/participation/order-lookup.js'
import { createParticipationController } from '../modules/live/participation/participation.controller.js'
import { createParticipationRepository } from '../modules/live/participation/participation.repository.js'
import { participationResponse } from '../modules/live/participation/participation.schemas.js'
import { createParticipationService } from '../modules/live/participation/participation.service.js'
import { getPostgresPool } from '../plugins/postgres.js'

export const participationRoutes: FastifyPluginAsync<{
  origin: string
  secret: string
  orderLookup?: OrderLookupConfig
}> = async (app, { orderLookup, ...auth }) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const pool = getPostgresPool(app)
  const handler = createParticipationController(
    createSessionService(createSessionRepository(pool), auth.secret),
    createParticipationService(
      createParticipationRepository(pool),
      createOrderLookup(orderLookup),
    ),
    auth,
  )

  app.setErrorHandler((error) => {
    if (isPostgresUnavailable(error)) {
      throw new HttpProblem(
        503,
        apiErrorCodes.serviceUnavailable,
        'Participation is temporarily unavailable',
        { cause: error },
      )
    }

    throw error
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/lots/:lotId/participation',
    schema: {
      params: lotParams,
      querystring: {
        type: 'object',
        additionalProperties: false,
        properties: {},
      },
      response: { 200: participationResponse },
    },
    onRequest: async (_request, reply) => {
      reply.header('Cache-Control', 'private, no-store')
    },
    handler,
  })
}
