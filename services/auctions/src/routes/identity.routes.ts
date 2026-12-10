import {
  sessionIntrospectionPath,
  type JsonSchemaToTsProvider,
} from '@auction/http'
import type { FastifyPluginAsync } from 'fastify'
import {
  createIdentityController,
  type IdentityOptions,
} from '../modules/auth/identity/identity.controller.js'
import {
  editorAssertionBody,
  introspectionBody,
  introspectionResponse,
} from '../modules/auth/identity/identity.schemas.js'
import { createSessionRepository } from '../modules/auth/session/session.repository.js'
import { sessionResponse } from '../modules/auth/session/session.schemas.js'
import { getPostgresPool } from '../plugins/postgres.js'

export const identityRoutes: FastifyPluginAsync<IdentityOptions> = async (
  app,
  config,
) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const controller = createIdentityController(
    createSessionRepository(getPostgresPool(app)),
    config,
  )

  routes.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
  })

  if (config.dealsToken) {
    routes.route({
      method: 'POST',
      url: sessionIntrospectionPath,
      onRequest: controller.authenticateService,
      schema: {
        body: introspectionBody,
        response: { 200: introspectionResponse },
      },
      handler: controller.introspect,
    })
  }

  if (config.localEditorSecret) {
    routes.route({
      method: 'POST',
      url: '/internal/auth/editor/session',
      schema: {
        body: editorAssertionBody,
        response: { 200: sessionResponse },
      },
      handler: controller.issueEditorSession,
    })
  }
}
