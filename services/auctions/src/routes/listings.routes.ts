import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem, type JsonSchemaToTsProvider } from '@auction/http'
import { createIdempotentCommands } from '@auction/postgres'
import type { FastifyPluginAsync } from 'fastify'
import { createSessionRepository } from '../modules/auth/session/session.repository.js'
import { createSessionService } from '../modules/auth/session/session.service.js'
import { createListingsController } from '../modules/listings/listings.controller.js'
import { validateListingJsonAmounts } from '../modules/listings/listings.json.js'
import { createListingsRepository } from '../modules/listings/listings.repository.js'
import {
  categoryPage,
  editorListingQuery,
  listingCreateInput,
  listingDecision,
  listingInput,
  listingPage,
  listingParams,
  listingPhotoParams,
  listingResponse,
  listingReviewInput,
  listingSubmission,
} from '../modules/listings/listings.schemas.js'
import { createListingsService } from '../modules/listings/listings.service.js'
import type { createUploadsStorage } from '../modules/uploads/uploads.storage.js'
import { getPostgresPool } from '../plugins/postgres.js'
import { isPostgresUnavailable } from '../utils/postgres-errors.js'
import { commandHeaders, pageQuery } from '../utils/resource-schemas.js'

type ListingsRouteOptions = {
  origin: string
  secret: string
  storage?: ReturnType<typeof createUploadsStorage>
}

export const listingsRoutes: FastifyPluginAsync<ListingsRouteOptions> = async (
  app,
  config,
) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const pool = getPostgresPool(app)
  const controller = createListingsController(
    createSessionService(createSessionRepository(pool), config.secret),
    createListingsService(
      createListingsRepository(pool),
      createIdempotentCommands(pool, 'auctions'),
      config.secret,
    ),
    config,
  )

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
  })

  const parseJson = app.getDefaultJsonParser('error', 'error')
  app.removeContentTypeParser('application/json')
  app.addContentTypeParser<string>(
    'application/json',
    { parseAs: 'string' },
    (request, body, done) => {
      void parseJson(request, body, (error, parsed) => {
        if (error) {
          done(error)

          return
        }

        try {
          validateListingJsonAmounts(body)
        } catch (validationError) {
          done(
            validationError instanceof HttpProblem
              ? validationError
              : new HttpProblem(
                  400,
                  apiErrorCodes.invalidRequest,
                  'Invalid JSON body',
                ),
          )

          return
        }

        done(null, parsed)
      })
    },
  )

  app.setErrorHandler((error) => {
    if (isPostgresUnavailable(error)) {
      throw new HttpProblem(
        503,
        apiErrorCodes.serviceUnavailable,
        'Listings are temporarily unavailable',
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
    url: '/api/v1/me/listings',
    schema: { querystring: pageQuery, response: { 200: listingPage } },
    handler: controller.listOwn,
  })

  routes.route({
    method: 'POST',
    url: '/api/v1/me/listings',
    schema: {
      headers: commandHeaders,
      body: listingCreateInput,
      response: { 200: listingResponse, 201: listingResponse },
    },
    handler: controller.create,
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/me/listings/:listingId',
    schema: { params: listingParams, response: { 200: listingResponse } },
    handler: controller.detail('owner'),
  })

  routes.route({
    method: 'PUT',
    url: '/api/v1/me/listings/:listingId',
    schema: {
      params: listingParams,
      headers: commandHeaders,
      body: listingInput,
      response: { 200: listingResponse },
    },
    handler: controller.replace,
  })

  routes.route({
    method: 'POST',
    url: '/api/v1/me/listings/:listingId/submissions',
    schema: {
      params: listingParams,
      headers: commandHeaders,
      response: { 200: listingSubmission, 201: listingSubmission },
    },
    handler: controller.submit,
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/editor/listings',
    schema: { querystring: editorListingQuery, response: { 200: listingPage } },
    handler: controller.listForReview,
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/editor/listings/:listingId',
    schema: { params: listingParams, response: { 200: listingResponse } },
    handler: controller.detail('editor'),
  })

  routes.route({
    method: 'POST',
    url: '/api/v1/editor/listings/:listingId/decisions',
    schema: {
      params: listingParams,
      headers: commandHeaders,
      body: listingReviewInput,
      response: { 200: listingDecision, 201: listingDecision },
    },
    handler: controller.review,
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/me/listings/:listingId/photos/:photoId',
    schema: { params: listingPhotoParams },
    handler: controller.photo('owner'),
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/editor/listings/:listingId/photos/:photoId',
    schema: { params: listingPhotoParams },
    handler: controller.photo('editor'),
  })
}
