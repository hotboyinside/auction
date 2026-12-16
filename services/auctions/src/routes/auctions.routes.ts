import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem, type JsonSchemaToTsProvider } from '@auction/http'
import { createOutbox } from '@auction/messaging'
import { createIdempotentCommands } from '@auction/postgres'
import type { FastifyPluginAsync } from 'fastify'
import { createAuctionsController } from '../modules/auctions/auctions.controller.js'
import { createAuctionsRepository } from '../modules/auctions/auctions.repository.js'
import {
  auctionQuery,
  auctionParams,
  lotParams,
  draftInput,
  draft,
  auctionPage,
  publicationInput,
  publication,
  withdrawalInput,
  withdrawal,
} from '../modules/auctions/auctions.schemas.js'
import {
  AuctionConflict,
  auctionETag,
  createAuctionsService,
} from '../modules/auctions/auctions.service.js'
import { createSessionRepository } from '../modules/auth/session/session.repository.js'
import { createSessionService } from '../modules/auth/session/session.service.js'
import { getPostgresPool } from '../plugins/postgres.js'
import { isPostgresUnavailable } from '../utils/postgres-errors.js'
import { commandHeaders } from '../utils/resource-schemas.js'

type AuctionOptions = { origin: string; secret: string }

export const auctionsRoutes: FastifyPluginAsync<AuctionOptions> = async (
  app,
  config,
) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const pool = getPostgresPool(app)
  const controller = createAuctionsController(
    createSessionService(createSessionRepository(pool), config.secret),
    createAuctionsService(
      createAuctionsRepository(pool),
      createIdempotentCommands(pool, 'auctions'),
      createOutbox(pool, 'auctions'),
      config.secret,
    ),
    config,
  )

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
  })

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AuctionConflict) {
      reply.header('ETag', auctionETag(error.version))
    }

    if (isPostgresUnavailable(error)) {
      throw new HttpProblem(
        503,
        apiErrorCodes.serviceUnavailable,
        'Auctions are temporarily unavailable',
        { cause: error },
      )
    }

    throw error
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/editor/auctions',
    schema: { querystring: auctionQuery, response: { 200: auctionPage } },
    handler: controller.list,
  })
  routes.route({
    method: 'POST',
    url: '/api/v1/editor/auctions',
    schema: {
      headers: commandHeaders,
      body: draftInput,
      response: { 200: draft, 201: draft },
    },
    handler: controller.create,
  })
  routes.route({
    method: 'GET',
    url: '/api/v1/editor/auctions/:auctionId',
    schema: { params: auctionParams, response: { 200: draft } },
    handler: controller.get,
  })
  routes.route({
    method: 'PUT',
    url: '/api/v1/editor/auctions/:auctionId',
    schema: {
      params: auctionParams,
      headers: commandHeaders,
      body: draftInput,
      response: { 200: draft },
    },
    handler: controller.replace,
  })
  routes.route({
    method: 'POST',
    url: '/api/v1/editor/auctions/:auctionId/publications',
    schema: {
      params: auctionParams,
      headers: commandHeaders,
      body: publicationInput,
      response: { 200: publication, 201: publication },
    },
    handler: controller.publish,
  })
  routes.route({
    method: 'POST',
    url: '/api/v1/editor/lots/:lotId/withdrawals',
    schema: {
      params: lotParams,
      headers: commandHeaders,
      body: withdrawalInput,
      response: { 200: withdrawal, 201: withdrawal },
    },
    handler: controller.withdraw,
  })
}
