import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem, type JsonSchemaToTsProvider } from '@auction/http'
import { createIdempotentCommands } from '@auction/postgres'
import type { FastifyPluginAsync } from 'fastify'
import { createSessionRepository } from '../modules/auth/session/session.repository.js'
import { createSessionService } from '../modules/auth/session/session.service.js'
import { lotParams } from '../modules/catalog/catalog.schemas.js'
import {
  createDeliveryController,
  createDeliveryQuoteController,
} from '../modules/delivery/delivery.controller.js'
import { createDeliveryRepository } from '../modules/delivery/delivery.repository.js'
import {
  cityPage,
  cityQuery,
  deliveryQuote,
  optionPage,
  optionQuery,
  quoteInput,
} from '../modules/delivery/delivery.schemas.js'
import { createDeliveryService } from '../modules/delivery/delivery.service.js'
import { getPostgresPool } from '../plugins/postgres.js'
import { isPostgresUnavailable } from '../utils/postgres-errors.js'
import { commandHeaders } from '../utils/resource-schemas.js'

type DeliveryOptions = {
  cursorSecret: string
  auth?: { origin: string; secret: string }
}

export const deliveryRoutes: FastifyPluginAsync<DeliveryOptions> = async (
  app,
  { cursorSecret, auth },
) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const pool = getPostgresPool(app)
  const service = createDeliveryService(
    createDeliveryRepository(pool),
    createIdempotentCommands(pool, 'auctions'),
    cursorSecret,
  )

  const controller = createDeliveryController(service)

  app.addHook('onRequest', async (request, reply) => {
    reply.header(
      'Cache-Control',
      request.method === 'POST' ? 'private, no-store' : 'no-store',
    )
  })

  app.setErrorHandler((error) => {
    if (isPostgresUnavailable(error)) {
      throw new HttpProblem(
        503,
        apiErrorCodes.serviceUnavailable,
        'Delivery is temporarily unavailable',
        { cause: error },
      )
    }

    throw error
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/shipping-cities',
    schema: { querystring: cityQuery, response: { 200: cityPage } },
    handler: controller.cities,
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/lots/:lotId/delivery-options',
    schema: {
      params: lotParams,
      querystring: optionQuery,
      response: { 200: optionPage },
    },
    handler: controller.options,
  })

  if (auth) {
    const quoteController = createDeliveryQuoteController(
      createSessionService(createSessionRepository(pool), auth.secret),
      service,
      auth,
    )

    routes.route({
      method: 'POST',
      url: '/api/v1/lots/:lotId/delivery-quotes',
      schema: {
        params: lotParams,
        headers: commandHeaders,
        body: quoteInput,
        response: { 200: deliveryQuote, 201: deliveryQuote },
      },
      handler: quoteController.create,
    })
  }
}
