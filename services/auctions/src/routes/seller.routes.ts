import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem, type JsonSchemaToTsProvider } from '@auction/http'
import { createIdempotentCommands } from '@auction/postgres'
import type { FastifyPluginAsync } from 'fastify'
import { createSessionRepository } from '../modules/auth/session/session.repository.js'
import { createSessionService } from '../modules/auth/session/session.service.js'
import { createSellerController } from '../modules/seller/seller.controller.js'
import { createSellerRepository } from '../modules/seller/seller.repository.js'
import {
  reviewInput,
  reviewResponse,
  sellerInput,
  sellerListQuery,
  sellerPage,
  sellerParams,
  sellerResponse,
  sellerWriteHeaders,
} from '../modules/seller/seller.schemas.js'
import { createSellerService } from '../modules/seller/seller.service.js'
import { getPostgresPool } from '../plugins/postgres.js'
import { isPostgresUnavailable } from '../utils/postgres-errors.js'

type SellerRouteOptions = { origin: string; secret: string }

export const sellerRoutes: FastifyPluginAsync<SellerRouteOptions> = async (
  app,
  config,
) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const pool = getPostgresPool(app)
  const controller = createSellerController(
    createSessionService(createSessionRepository(pool), config.secret),
    createSellerService(
      createSellerRepository(pool),
      createIdempotentCommands(pool, 'auctions'),
      config.secret,
    ),
    config,
  )

  routes.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
  })

  routes.setErrorHandler((error) => {
    if (isPostgresUnavailable(error)) {
      throw new HttpProblem(
        503,
        apiErrorCodes.serviceUnavailable,
        'Seller profiles are temporarily unavailable',
        { cause: error },
      )
    }

    throw error
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/me/seller-profile',
    schema: { response: { 200: sellerResponse } },
    handler: controller.getOwn,
  })

  routes.route({
    method: 'PUT',
    url: '/api/v1/me/seller-profile',
    schema: {
      headers: sellerWriteHeaders,
      body: sellerInput,
      response: { 200: sellerResponse, 201: sellerResponse },
    },
    handler: controller.replace,
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/editor/seller-profiles',
    schema: { querystring: sellerListQuery, response: { 200: sellerPage } },
    handler: controller.list,
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/editor/seller-profiles/:sellerId',
    schema: { params: sellerParams, response: { 200: sellerResponse } },
    handler: controller.getForReview,
  })

  routes.route({
    method: 'POST',
    url: '/api/v1/editor/seller-profiles/:sellerId/decisions',
    schema: {
      params: sellerParams,
      headers: sellerWriteHeaders,
      body: reviewInput,
      response: { 200: reviewResponse, 201: reviewResponse },
    },
    handler: controller.review,
  })
}
