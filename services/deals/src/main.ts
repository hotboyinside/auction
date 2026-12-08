import { Pool } from 'pg'
import { buildApp } from './app.js'
import { readConfig } from './config.js'

const connectionTimeoutMs = 2_500
const queryTimeoutMs = 2_500

const config = readConfig()
const pool = config.databaseUrl
  ? new Pool({
      connectionString: config.databaseUrl,
      connectionTimeoutMillis: connectionTimeoutMs,
      query_timeout: queryTimeoutMs,
    })
  : undefined

const app = buildApp({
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
