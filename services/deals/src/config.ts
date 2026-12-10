import {
  readNodeEnv,
  readPort,
  readServiceToken,
  readString,
  readUrl,
} from '@auction/env'
import type { Env } from '@auction/env'
import type { AuctionsIdentity } from './modules/auth/session-authorization.js'

export function readConfig(env: Env = process.env) {
  const host = readString(env, 'DEALS_HOST', '127.0.0.1')
  const port = readPort(env, 'DEALS_PORT', 3002)
  const databaseUrl = readUrl(env, 'DEALS_DATABASE_URL', [
    'postgres:',
    'postgresql:',
  ])?.href

  const isProduction = readNodeEnv(env) === 'production'

  if (isProduction && !databaseUrl) {
    throw new Error('DEALS_DATABASE_URL is required in production')
  }

  const origin = readUrl(
    env,
    'DEALS_AUCTIONS_ORIGIN',
    isProduction ? ['https:'] : ['http:', 'https:'],
  )

  if (origin && origin.href !== origin.origin + '/') {
    throw new Error('DEALS_AUCTIONS_ORIGIN must contain only an HTTP origin')
  }

  const token = readServiceToken(env, 'DEALS_AUCTIONS_AUTH_TOKEN')

  if ((origin || token) && (!origin || !token)) {
    throw new Error(
      'DEALS_AUCTIONS_ORIGIN and DEALS_AUCTIONS_AUTH_TOKEN are required together',
    )
  }

  const identity: AuctionsIdentity | undefined =
    origin && token ? { origin, token } : undefined

  return { host, port, databaseUrl, identity }
}
