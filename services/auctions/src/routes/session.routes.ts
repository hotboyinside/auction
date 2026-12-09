import type { JsonSchemaToTsProvider } from '@auction/http'
import type { FastifyPluginAsync } from 'fastify'
import { createSessionController } from '../modules/auth/session/session.controller.js'
import { createSessionRepository } from '../modules/auth/session/session.repository.js'
import {
  challengeParams,
  confirmationBody,
  logoutHeaders,
  sessionResponse,
} from '../modules/auth/session/session.schemas.js'
import { getPostgresPool } from '../plugins/postgres.js'

type SessionRouteOptions = {
  origin: string
  secret: string
}

export const sessionRoutes: FastifyPluginAsync<SessionRouteOptions> = async (
  app,
  config,
) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const controller = createSessionController(
    createSessionRepository(getPostgresPool(app)),
    config,
  )

  routes.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
  })

  routes.route({
    method: 'PUT',
    url: '/api/v1/auth/email-challenges/:challengeId/session',
    schema: {
      params: challengeParams,
      body: confirmationBody,
      response: { 200: sessionResponse },
    },
    handler: controller.confirm,
  })

  routes.route({
    method: 'GET',
    url: '/api/v1/me/session',
    schema: { response: { 200: sessionResponse } },
    handler: controller.current,
  })

  routes.route({
    method: 'POST',
    url: '/api/v1/me/session',
    schema: { response: { 200: sessionResponse } },
    handler: controller.refresh,
  })

  routes.route({
    method: 'DELETE',
    url: '/api/v1/me/session',
    schema: { headers: logoutHeaders },
    handler: controller.end,
  })
}
