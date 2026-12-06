import { readNodeEnv, readPort, readString, readUrl } from '@auction/env'
import type { Env } from '@auction/env'

export function readConfig(env: Env = process.env) {
  const host = readString(env, 'DEALS_HOST', '127.0.0.1')
  const port = readPort(env, 'DEALS_PORT', 3002)
  const databaseUrl = readUrl(env, 'DEALS_DATABASE_URL', [
    'postgres:',
    'postgresql:',
  ])?.href

  if (readNodeEnv(env) === 'production' && !databaseUrl) {
    throw new Error('DEALS_DATABASE_URL is required in production')
  }

  return { host, port, databaseUrl }
}
