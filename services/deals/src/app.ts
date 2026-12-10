import { createHttpApp } from '@auction/http'
import type { HttpAppOptions } from '@auction/http'
import {
  createDealsAuthorization,
  type AuctionsIdentity,
} from './modules/auth/session-authorization.js'

declare module 'fastify' {
  interface FastifyInstance {
    authorizeSession: ReturnType<typeof createDealsAuthorization>
  }
}

export function buildApp({
  identity,
  ...options
}: HttpAppOptions & { identity?: AuctionsIdentity } = {}) {
  const app = createHttpApp('deals', options)
  app.decorate('authorizeSession', createDealsAuthorization(identity))

  return app
}
