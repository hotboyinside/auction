import {
  readBoolean,
  readNodeEnv,
  readPort,
  readString,
  readUrl,
} from '@auction/env'
import type { Env } from '@auction/env'

export function readConfig(env: Env = process.env) {
  const host = readString(env, 'AUCTIONS_HOST', '127.0.0.1')
  const port = readPort(env, 'AUCTIONS_PORT', 3001)
  const databaseUrl = readUrl(env, 'AUCTIONS_DATABASE_URL', [
    'postgres:',
    'postgresql:',
  ])?.href

  const fixtureEnabled = readBoolean(env, 'AUCTIONS_FOUNDATION_FIXTURE')
  const isProduction = readNodeEnv(env) === 'production'

  if (isProduction && !databaseUrl) {
    throw new Error('AUCTIONS_DATABASE_URL is required in production')
  }

  if (fixtureEnabled && (isProduction || !databaseUrl)) {
    throw new Error(
      'AUCTIONS_FOUNDATION_FIXTURE requires a local AUCTIONS_DATABASE_URL',
    )
  }

  return { host, port, databaseUrl, fixtureEnabled }
}
