import Fastify from 'fastify'
import type { FastifyServerOptions } from 'fastify'
import { installProblemHandlers } from './problem.js'
import { healthRoutes } from './health.routes.js'
import type { HealthOptions } from './health.routes.js'

export { createPagination } from './pagination.js'
export { equalCredentials, hmac } from './credentials.js'
export type { JsonSchemaToTsProvider } from '@fastify/type-provider-json-schema-to-ts'
export { HttpProblem, internalApiErrorCodes } from './problem.js'
export {
  actorRoles,
  requireActorRole,
  requireResourceOwner,
  requireSessionActor,
  sessionIntrospectionPath,
  type ActorRole,
  type SessionActor,
  type SessionIntent,
} from './authorization.js'

export type HttpAppOptions = {
  isReady?: HealthOptions['isReady']
  logger?: FastifyServerOptions['logger']
  trustProxy?: FastifyServerOptions['trustProxy']
}

export function createHttpApp(
  service: string,
  {
    isReady = async () => false,
    logger = false,
    trustProxy = false,
  }: HttpAppOptions = {},
) {
  const app = Fastify({
    logger,
    trustProxy,
    ajv: {
      customOptions: {
        coerceTypes: false,
        removeAdditional: false,
        useDefaults: false,
      },
    },
  })

  installProblemHandlers(app)
  app.register(healthRoutes, { service, isReady })

  return app
}
