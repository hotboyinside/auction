import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem, type JsonSchemaToTsProvider } from '@auction/http'
import type { FastifyPluginAsync } from 'fastify'
import { createSessionRepository } from '../modules/auth/session/session.repository.js'
import { createSessionService } from '../modules/auth/session/session.service.js'
import { createBidsController } from '../modules/live/bids/bids.controller.js'
import { createBidsRepository } from '../modules/live/bids/bids.repository.js'
import {
  bidIntent,
  bidParams,
  bidResponse,
} from '../modules/live/bids/bids.schemas.js'
import { createBidsService } from '../modules/live/bids/bids.service.js'
import { getPostgresPool } from '../plugins/postgres.js'
import { registerMonetaryJsonParser } from '../utils/monetary-json.js'
import { isPostgresUnavailable } from '../utils/postgres-errors.js'

export const bidsRoutes: FastifyPluginAsync<{
  origin: string
  secret: string
}> = async (app, config) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const pool = getPostgresPool(app)
  const controller = createBidsController(
    createSessionService(createSessionRepository(pool), config.secret),
    createBidsService(pool, createBidsRepository(pool)),
    config,
  )

  const url = '/api/v1/lots/:lotId/bid-requests/:bidRequestId'

  registerMonetaryJsonParser(app)
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
  })

  app.setErrorHandler((error) => {
    if (isPostgresUnavailable(error)) {
      throw new HttpProblem(
        503,
        apiErrorCodes.serviceUnavailable,
        'Bidding is temporarily unavailable',
        { cause: error },
      )
    }

    throw error
  })

  routes.route({
    method: 'PUT',
    url,
    schema: {
      params: bidParams,
      body: bidIntent,
      response: { 200: bidResponse, 201: bidResponse },
    },
    handler: controller.submit,
  })

  routes.route({
    method: 'GET',
    url,
    schema: { params: bidParams, response: { 200: bidResponse } },
    handler: controller.get,
  })
}
