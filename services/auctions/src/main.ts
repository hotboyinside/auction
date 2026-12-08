import { buildApp } from './app.js'
import { readConfig } from './config.js'

const { host, port, ...config } = readConfig()

const app = buildApp({
  ...config,
  logger: { redact: ['req.headers.authorization', 'req.headers.cookie'] },
  trustProxy: config.emailChallenge ? (_address, hop) => hop === 0 : false,
})

try {
  await app.listen({ host, port })
} catch (error) {
  await app.close()
  throw error
}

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
