import { Pool } from 'pg'
import { buildApp } from './app.js'
import { readConfig } from './config.js'
import { listenForSnapshotUpdates } from './modules/foundation/snapshot.updates.js'

const config = readConfig()

const pool = config.databaseUrl
  ? new Pool({
      connectionString: config.databaseUrl,
      connectionTimeoutMillis: 2500,
      query_timeout: 2500,
    })
  : undefined

const snapshotUpdates =
  config.fixtureEnabled && config.databaseUrl
    ? await listenForSnapshotUpdates(config.databaseUrl)
    : undefined

const app = buildApp({
  logger: { redact: ['req.headers.authorization', 'req.headers.cookie'] },
  foundation: pool && snapshotUpdates ? { pool, snapshotUpdates } : undefined,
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

if (snapshotUpdates) {
  app.addHook('preClose', async () => snapshotUpdates.close())
}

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
