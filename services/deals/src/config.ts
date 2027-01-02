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

  const brokerUrl = readUrl(
    env,
    'DEALS_RABBIT_URL',
    isProduction ? ['amqps:'] : ['amqp:', 'amqps:'],
  )?.href

  const lookupToken = readServiceToken(env, 'DEALS_ORDER_LOOKUP_TOKEN')
  const cursorSecret = readServiceToken(env, 'DEALS_CURSOR_SECRET')

  if (
    (isProduction || brokerUrl || lookupToken || cursorSecret) &&
    (!databaseUrl || !identity || !brokerUrl || !lookupToken || !cursorSecret)
  ) {
    throw new Error(
      'Orders require the database, auctions identity, DEALS_RABBIT_URL, DEALS_ORDER_LOOKUP_TOKEN and DEALS_CURSOR_SECRET',
    )
  }

  const orders =
    brokerUrl && lookupToken && cursorSecret
      ? { brokerUrl, lookupToken, cursorSecret }
      : undefined

  if (orders && new Set([token, lookupToken, cursorSecret]).size !== 3) {
    throw new Error(
      'Deals service credentials and cursor secret must be distinct',
    )
  }

  return { host, port, databaseUrl, identity, orders }
}

export function assertFakePaymentsAllowed() {
  // У readNodeEnv есть значение по умолчанию. Для имитатора нужен явный выбор.
  const profile =
    process.env.NODE_ENV === undefined ? undefined : readNodeEnv(process.env)

  if (profile !== 'development' && profile !== 'test') {
    throw new Error('Fake payments require NODE_ENV set to development or test')
  }
}
