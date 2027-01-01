import { createHttpApp } from '@auction/http'
import type { HttpAppOptions } from '@auction/http'
import {
  createDealsAuthorization,
  type AuctionsIdentity,
} from './modules/auth/session-authorization.js'
import { ordersConsumer } from './plugins/orders-consumer.js'
import { ordersRoutes, type OrdersOptions } from './routes/orders.routes.js'

declare module 'fastify' {
  interface FastifyInstance {
    authorizeSession: ReturnType<typeof createDealsAuthorization>
  }
}

export function buildApp({
  identity,
  orders,
  ...options
}: HttpAppOptions & {
  identity?: AuctionsIdentity
  orders?: OrdersOptions & { brokerUrl?: string }
} = {}) {
  const app = createHttpApp('deals', options)
  app.decorate('authorizeSession', createDealsAuthorization(identity))

  if (orders) {
    const { brokerUrl, ...routes } = orders
    app.register(ordersRoutes, routes)

    if (brokerUrl) {
      app.register(ordersConsumer, { pool: orders.pool, brokerUrl })
    }
  }

  return app
}
