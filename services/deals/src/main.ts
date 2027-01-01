import { Pool } from 'pg'
import { buildApp } from './app.js'
import { readConfig } from './config.js'
import { postgresTimeouts } from './constants/timing.js'

const config = readConfig()
const pool = config.databaseUrl
  ? new Pool({
      connectionString: config.databaseUrl,
      connectionTimeoutMillis: postgresTimeouts.connectionMs,
      query_timeout: postgresTimeouts.queryMs,
    })
  : undefined

const app = buildApp({
  identity: config.identity,
  orders: pool && config.orders ? { pool, ...config.orders } : undefined,
  logger: { redact: ['req.headers.authorization', 'req.headers.cookie'] },
  isReady: async () => {
    if (!pool) {
      return false
    }

    await pool.query('SELECT 1')

    return true
  },
})

pool?.on('error', () => app.log.warn('Idle PostgreSQL connection lost'))
app.addHook('onClose', async () => pool?.end())
await app.listen({ host: config.host, port: config.port })

async function stop() {
  try {
    await app.close()
  } catch {
    app.log.error('Service shutdown failed')
    process.exitCode = 1
  }
}

process.once('SIGINT', () => void stop())
process.once('SIGTERM', () => void stop())
