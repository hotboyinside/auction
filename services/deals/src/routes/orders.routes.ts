import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem, type JsonSchemaToTsProvider } from '@auction/http'
import {
  createIdempotentCommands,
  isPostgresUnavailable,
} from '@auction/postgres'
import type { FastifyPluginAsync } from 'fastify'
import type { Pool } from 'pg'
import { createOrdersController } from '../modules/orders/orders.controller.js'
import { createOrdersRepository } from '../modules/orders/orders.repository.js'
import {
  buyerOrder,
  contactBody,
  contactHeaders,
  lookupBody,
  lookupResponse,
  orderParams,
  orderQuery,
  ordersPage,
  ordersQuery,
  orderView,
} from '../modules/orders/orders.schemas.js'
import {
  createOrdersService,
  OrderConflict,
} from '../modules/orders/orders.service.js'

export type OrdersOptions = {
  pool: Pool
  cursorSecret: string
  lookupToken: string
}

export const ordersRoutes: FastifyPluginAsync<OrdersOptions> = async (
  app,
  { pool, cursorSecret, lookupToken },
) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const controller = createOrdersController(
    createOrdersService(
      createOrdersRepository(pool),
      createIdempotentCommands(pool, 'deals'),
      cursorSecret,
    ),
    lookupToken,
  )

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
  })

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof OrderConflict) {
      reply.header('ETag', error.etag)
    }

    if (isPostgresUnavailable(error)) {
      throw new HttpProblem(
        503,
        apiErrorCodes.serviceUnavailable,
        'Orders are temporarily unavailable',
        { cause: error },
      )
    }

    throw error
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/me/orders',
    schema: { querystring: ordersQuery, response: { 200: ordersPage } },
    handler: controller.list,
  })
  routes.route({
    method: 'GET',
    url: '/api/v1/orders/:orderId',
    schema: {
      params: orderParams,
      querystring: orderQuery,
      response: { 200: orderView },
    },
    handler: controller.get,
  })
  routes.route({
    method: 'PUT',
    url: '/api/v1/orders/:orderId/fulfillment-contact',
    schema: {
      params: orderParams,
      headers: contactHeaders,
      body: contactBody,
      response: { 200: buyerOrder },
    },
    handler: controller.setContact,
  })
  routes.route({
    method: 'POST',
    url: '/internal/orders/lookup',
    onRequest: controller.authenticateService,
    schema: { body: lookupBody, response: { 200: lookupResponse } },
    handler: controller.lookup,
  })
}
