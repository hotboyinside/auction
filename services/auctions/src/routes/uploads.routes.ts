import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem, type JsonSchemaToTsProvider } from '@auction/http'
import { createIdempotentCommands } from '@auction/postgres'
import type { FastifyPluginAsync } from 'fastify'
import { createSessionRepository } from '../modules/auth/session/session.repository.js'
import { createSessionService } from '../modules/auth/session/session.service.js'
import { createUploadsController } from '../modules/uploads/uploads.controller.js'
import { createUploadsRepository } from '../modules/uploads/uploads.repository.js'
import {
  uploadHeaders,
  uploadParams,
  uploadResult,
  uploadStatus,
} from '../modules/uploads/uploads.schemas.js'
import { createUploadsService } from '../modules/uploads/uploads.service.js'
import {
  createUploadsStorage,
  type UploadsStorageConfig,
} from '../modules/uploads/uploads.storage.js'
import { getPostgresPool } from '../plugins/postgres.js'
import { isPostgresUnavailable } from '../utils/postgres-errors.js'

type UploadsRouteOptions = {
  origin: string
  secret: string
  storage: UploadsStorageConfig
}

export const uploadsRoutes: FastifyPluginAsync<UploadsRouteOptions> = async (
  app,
  config,
) => {
  const pool = getPostgresPool(app)
  const storage = createUploadsStorage(config.storage)
  const controller = createUploadsController(
    createSessionService(createSessionRepository(pool), config.secret),
    createUploadsService(
      createUploadsRepository(pool),
      createIdempotentCommands(pool, 'auctions'),
      storage,
    ),
    config,
  )

  app.addHook('onClose', async () => storage.close())
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
  })

  app.addContentTypeParser('multipart/form-data', (_request, payload, done) => {
    done(null, payload)
  })

  app.setErrorHandler((error) => {
    if (isPostgresUnavailable(error)) {
      throw new HttpProblem(
        503,
        apiErrorCodes.serviceUnavailable,
        'File uploads are temporarily unavailable',
        { cause: error },
      )
    }

    throw error
  })

  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  routes.route({
    method: 'POST',
    url: '/api/v1/uploads',
    schema: {
      headers: uploadHeaders,
      response: { 200: uploadResult, 201: uploadResult, 202: uploadResult },
    },
    handler: controller.create,
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/uploads/:uploadId',
    schema: { params: uploadParams, response: { 200: uploadStatus } },
    handler: controller.status,
  })
}
