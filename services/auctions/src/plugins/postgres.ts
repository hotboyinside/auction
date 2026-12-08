import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import fastifyPlugin from 'fastify-plugin'
import { Pool } from 'pg'
import { postgresTimeouts } from '../constants/timing.js'

const poolDecorator = 'postgresPool'

type PostgresOptions = {
  connectionString: string
}

const registerPostgres: FastifyPluginAsync<PostgresOptions> = async (
  app,
  { connectionString },
) => {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: postgresTimeouts.connectionMs,
    query_timeout: postgresTimeouts.queryMs,
  })

  pool.on('error', () => app.log.warn('Idle PostgreSQL connection lost'))
  app.decorate(poolDecorator, pool)
  app.addHook('onClose', async () => pool.end())
}

export const postgresPlugin = fastifyPlugin(registerPostgres, {
  name: 'auctions-postgres',
  fastify: '5.x',
})

export function getPostgresPool(app: FastifyInstance) {
  return app.getDecorator<Pool>(poolDecorator)
}
