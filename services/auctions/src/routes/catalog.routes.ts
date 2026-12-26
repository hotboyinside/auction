import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem, type JsonSchemaToTsProvider } from '@auction/http'
import type { FastifyPluginAsync } from 'fastify'
import { createCatalogController } from '../modules/catalog/catalog.controller.js'
import { createCatalogRepository } from '../modules/catalog/catalog.repository.js'
import {
  auctionQuery,
  auctionParams,
  lotParams,
  auctionPage,
  categoryPage,
  lotPage,
  auction,
  lot,
} from '../modules/catalog/catalog.schemas.js'
import { createCatalogService } from '../modules/catalog/catalog.service.js'
import { getPostgresPool } from '../plugins/postgres.js'
import { isPostgresUnavailable } from '../utils/postgres-errors.js'
import { pageQuery } from '../utils/resource-schemas.js'

export const catalogRoutes: FastifyPluginAsync<{ secret: string }> = async (
  app,
  { secret },
) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const repository = createCatalogRepository(getPostgresPool(app))
  const controller = createCatalogController(
    createCatalogService(repository, secret),
  )

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
  })

  app.setErrorHandler((error) => {
    if (isPostgresUnavailable(error)) {
      throw new HttpProblem(
        503,
        apiErrorCodes.serviceUnavailable,
        'The catalog is temporarily unavailable',
        { cause: error },
      )
    }

    throw error
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/categories',
    schema: { querystring: pageQuery, response: { 200: categoryPage } },
    handler: controller.categories,
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/auctions',
    schema: { querystring: auctionQuery, response: { 200: auctionPage } },
    handler: controller.listAuctions,
  })
  routes.route({
    method: 'GET',
    url: '/api/v1/auctions/:auctionId',
    schema: { params: auctionParams, response: { 200: auction } },
    handler: controller.getAuction,
  })
  routes.route({
    method: 'GET',
    url: '/api/v1/auctions/:auctionId/lots',
    schema: {
      params: auctionParams,
      querystring: pageQuery,
      response: { 200: lotPage },
    },
    handler: controller.listLots,
  })
  routes.route({
    method: 'GET',
    url: '/api/v1/lots/:lotId',
    schema: { params: lotParams, response: { 200: lot } },
    handler: controller.getLot,
  })
}
