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

  const origin = readUrl(env, 'AUCTIONS_WEB_ORIGIN', ['http:', 'https:'])
  const secret = env.AUCTIONS_AUTH_SECRET

  if (origin && origin.href !== origin.origin + '/') {
    throw new Error('AUCTIONS_WEB_ORIGIN must contain only an HTTP origin')
  }

  if (
    (origin || secret !== undefined) &&
    (!origin || !secret || secret.trim().length < 32 || !databaseUrl)
  ) {
    throw new Error(
      'Email authentication requires AUCTIONS_WEB_ORIGIN, AUCTIONS_DATABASE_URL and AUCTIONS_AUTH_SECRET (at least 32 characters)',
    )
  }

  if (isProduction && origin && origin.protocol !== 'https:') {
    throw new Error('AUCTIONS_WEB_ORIGIN must use HTTPS in production')
  }

  const emailChallenge =
    origin && secret ? { origin: origin.origin, secret } : undefined

  return { host, port, databaseUrl, fixtureEnabled, emailChallenge }
}
