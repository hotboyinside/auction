import {
  minSecretLength,
  readBoolean,
  readNodeEnv,
  readPort,
  readServiceToken,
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

  const catalogCursorSecret = readServiceToken(
    env,
    'AUCTIONS_CATALOG_CURSOR_SECRET',
  )

  if (isProduction && !catalogCursorSecret) {
    throw new Error('AUCTIONS_CATALOG_CURSOR_SECRET is required in production')
  }

  const origin = readUrl(env, 'AUCTIONS_WEB_ORIGIN', ['http:', 'https:'])
  const secret = env.AUCTIONS_AUTH_SECRET

  if (origin && origin.href !== origin.origin + '/') {
    throw new Error('AUCTIONS_WEB_ORIGIN must contain only an HTTP origin')
  }

  if (
    (origin || secret !== undefined) &&
    (!origin ||
      !secret ||
      secret.trim().length < minSecretLength ||
      !databaseUrl)
  ) {
    throw new Error(
      `Email authentication requires AUCTIONS_WEB_ORIGIN, AUCTIONS_DATABASE_URL and AUCTIONS_AUTH_SECRET (at least ${minSecretLength} characters)`,
    )
  }

  if (isProduction && origin && origin.protocol !== 'https:') {
    throw new Error('AUCTIONS_WEB_ORIGIN must use HTTPS in production')
  }

  const emailChallenge =
    origin && secret ? { origin: origin.origin, secret } : undefined

  const brokerUrl = readUrl(
    env,
    'AUCTIONS_RABBIT_URL',
    isProduction ? ['amqps:'] : ['amqp:', 'amqps:'],
  )?.href

  const token = env.AUCTIONS_MAIL_WORKER_TOKEN
  const isMailRequired = isProduction && emailChallenge !== undefined

  if (
    (isMailRequired || brokerUrl || token !== undefined) &&
    (!brokerUrl ||
      !token ||
      token.trim().length < minSecretLength ||
      !emailChallenge)
  ) {
    throw new Error(
      `Mail delivery requires AUCTIONS_RABBIT_URL, AUCTIONS_MAIL_WORKER_TOKEN (at least ${minSecretLength} characters) and email authentication`,
    )
  }

  const messaging =
    brokerUrl && token ? { brokerUrl, mailWorkerToken: token } : undefined

  const dealsToken = readServiceToken(env, 'AUCTIONS_DEALS_AUTH_TOKEN')
  const localEditorSecret = env.AUCTIONS_LOCAL_IDP_SECRET

  if (dealsToken && !emailChallenge) {
    throw new Error('AUCTIONS_DEALS_AUTH_TOKEN requires email authentication')
  }

  if (
    localEditorSecret !== undefined &&
    (!fixtureEnabled ||
      !emailChallenge ||
      localEditorSecret.trim().length < minSecretLength)
  ) {
    throw new Error(
      `AUCTIONS_LOCAL_IDP_SECRET requires local fixtures, email authentication and at least ${minSecretLength} characters`,
    )
  }

  const identity =
    dealsToken || localEditorSecret
      ? { dealsToken, localEditorSecret }
      : undefined

  const dealsOrigin = readUrl(
    env,
    'AUCTIONS_DEALS_ORIGIN',
    isProduction ? ['https:'] : ['http:', 'https:'],
  )

  if (dealsOrigin && dealsOrigin.href !== dealsOrigin.origin + '/') {
    throw new Error('AUCTIONS_DEALS_ORIGIN must contain only an HTTP origin')
  }

  const lookupToken = readServiceToken(env, 'AUCTIONS_ORDER_LOOKUP_TOKEN')

  if (
    ((isProduction && emailChallenge) || dealsOrigin || lookupToken) &&
    (!emailChallenge || !dealsOrigin || !lookupToken)
  ) {
    throw new Error(
      'Order lookup requires email authentication, AUCTIONS_DEALS_ORIGIN and AUCTIONS_ORDER_LOOKUP_TOKEN',
    )
  }

  if (
    lookupToken &&
    [
      dealsToken,
      token,
      secret,
      catalogCursorSecret,
      localEditorSecret,
    ].includes(lookupToken)
  ) {
    throw new Error(
      'AUCTIONS_ORDER_LOOKUP_TOKEN must be a separate service credential',
    )
  }

  const orderLookup =
    dealsOrigin && lookupToken
      ? { origin: dealsOrigin, token: lookupToken }
      : undefined

  const storageEndpoint = readUrl(env, 'AUCTIONS_S3_ENDPOINT', [
    'http:',
    'https:',
  ])

  const storageAccessKey = env.AUCTIONS_S3_ACCESS_KEY_ID
  const storageSecretKey = env.AUCTIONS_S3_SECRET_ACCESS_KEY
  const storageBucket = env.AUCTIONS_S3_PRIVATE_BUCKET
  const publicBucket = env.AUCTIONS_S3_PUBLIC_BUCKET

  if (
    (storageEndpoint ||
      storageAccessKey !== undefined ||
      storageSecretKey !== undefined ||
      storageBucket !== undefined ||
      publicBucket !== undefined) &&
    (!storageEndpoint ||
      !storageAccessKey?.trim() ||
      !storageSecretKey?.trim() ||
      !storageBucket?.trim() ||
      !publicBucket?.trim() ||
      !emailChallenge)
  ) {
    throw new Error(
      'Uploads require AUCTIONS_S3_ENDPOINT, AUCTIONS_S3_ACCESS_KEY_ID, AUCTIONS_S3_SECRET_ACCESS_KEY, AUCTIONS_S3_PRIVATE_BUCKET, AUCTIONS_S3_PUBLIC_BUCKET and email authentication',
    )
  }

  if (publicBucket && publicBucket.trim() === storageBucket?.trim()) {
    throw new Error(
      'AUCTIONS_S3_PUBLIC_BUCKET must differ from AUCTIONS_S3_PRIVATE_BUCKET',
    )
  }

  if (
    storageEndpoint &&
    (storageEndpoint.href !== storageEndpoint.origin + '/' ||
      (isProduction && storageEndpoint.protocol !== 'https:'))
  ) {
    throw new Error(
      'AUCTIONS_S3_ENDPOINT must be an origin and use HTTPS in production',
    )
  }

  const uploadsStorage =
    storageEndpoint &&
    storageAccessKey &&
    storageSecretKey &&
    storageBucket &&
    publicBucket
      ? {
          endpoint: storageEndpoint.origin,
          region: readString(env, 'AUCTIONS_S3_REGION', 'us-east-1'),
          bucket: storageBucket.trim(),
          publicBucket: publicBucket.trim(),
          accessKeyId: storageAccessKey,
          secretAccessKey: storageSecretKey,
          forcePathStyle: readBoolean(
            env,
            'AUCTIONS_S3_FORCE_PATH_STYLE',
            true,
          ),
        }
      : undefined

  return {
    host,
    port,
    databaseUrl,
    catalogCursorSecret,
    fixtureEnabled,
    emailChallenge,
    messaging,
    identity,
    orderLookup,
    uploadsStorage,
  }
}
