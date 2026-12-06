import type { FastifyPluginAsync } from 'fastify'

export type HealthOptions = {
  service: string
  isReady: () => Promise<boolean>
}

export const healthRoutes: FastifyPluginAsync<HealthOptions> = async (
  app,
  { service, isReady },
) => {
  app.get('/health/live', async () => ({ status: 'ok', service }))
  app.get('/health/ready', async (_request, reply) => {
    const ready = await isReady().catch(() => false)

    return reply
      .code(ready ? 200 : 503)
      .send({ status: ready ? 'ready' : 'unavailable' })
  })
}
