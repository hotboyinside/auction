import assert from 'node:assert/strict'
import test from 'node:test'
import { buildApp as auctions } from '../../services/auctions/src/app.js'
import { readConfig as readAuctionsConfig } from '../../services/auctions/src/config.js'
import { buildApp as deals } from '../../services/deals/src/app.js'
import { readConfig as readDealsConfig } from '../../services/deals/src/config.js'

for (const [service, buildApp] of [
  ['auctions', auctions],
  ['deals', deals],
] as const) {
  test(service + ' separates liveness and readiness', async (context) => {
    let ready = false
    const app = buildApp({ isReady: async () => ready })
    context.after(() => app.close())

    const live = await app.inject('/health/live')
    assert.equal(live.statusCode, 200)
    assert.deepEqual(live.json(), { status: 'ok', service })
    assert.equal((await app.inject('/health/ready')).statusCode, 503)

    ready = true
    const response = await app.inject('/health/ready')
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), { status: 'ready' })
  })

  test(service + ' does not expose database failures', async (context) => {
    const app = buildApp({
      isReady: async () => {
        throw new Error('internal database details')
      },
    })

    context.after(() => app.close())

    const response = await app.inject('/health/ready')
    assert.equal(response.statusCode, 503)
    assert.deepEqual(response.json(), { status: 'unavailable' })
  })
}

test('invalid runtime configuration fails before startup', () => {
  assert.throws(
    () => readAuctionsConfig({ AUCTIONS_PORT: 'wrong' }),
    /AUCTIONS_PORT/,
  )
  assert.throws(
    () => readDealsConfig({ DEALS_DATABASE_URL: 'https://example.test' }),
    /DEALS_DATABASE_URL/,
  )
  assert.throws(
    () => readDealsConfig({ NODE_ENV: 'production' }),
    /DEALS_DATABASE_URL/,
  )
  assert.throws(() => readDealsConfig({ NODE_ENV: 'prod' }), /NODE_ENV/)
  assert.throws(
    () => readAuctionsConfig({ AUCTIONS_PORT: '3e3' }),
    /AUCTIONS_PORT/,
  )
  assert.throws(
    () =>
      readDealsConfig({
        DEALS_DATABASE_URL: 'https://user:example-secret@example.test',
      }),
    (error) =>
      error instanceof Error &&
      error.message.includes('DEALS_DATABASE_URL') &&
      !error.message.includes('example-secret'),
  )
})

test('production email login requires the shared broker and the mail worker token', () => {
  const production = {
    NODE_ENV: 'production',
    AUCTIONS_CATALOG_CURSOR_SECRET: 'catalog-cursor-secret-for-tests-only',
    AUCTIONS_DATABASE_URL: 'postgres://localhost/auctions',
  }

  const emailLogin = {
    ...production,
    AUCTIONS_WEB_ORIGIN: 'https://auction.example.test',
    AUCTIONS_AUTH_SECRET: 'test-secret-with-more-than-thirty-two-characters',
  }

  const brokerUrl = 'amqps://rabbit.example.test/auction'
  const token = 'test-worker-token-with-more-than-thirty-two-characters'

  assert.throws(() => readAuctionsConfig(emailLogin), /AUCTIONS_RABBIT_URL/)
  assert.throws(
    () => readAuctionsConfig({ ...emailLogin, AUCTIONS_RABBIT_URL: brokerUrl }),
    /AUCTIONS_MAIL_WORKER_TOKEN/,
  )
  assert.throws(
    () =>
      readAuctionsConfig({ ...emailLogin, AUCTIONS_MAIL_WORKER_TOKEN: token }),
    /AUCTIONS_RABBIT_URL/,
  )
  assert.throws(
    () =>
      readAuctionsConfig({
        ...emailLogin,
        AUCTIONS_RABBIT_URL: 'amqp://rabbit.example.test/auction',
        AUCTIONS_MAIL_WORKER_TOKEN: token,
      }),
    /amqps/,
  )
  assert.deepEqual(
    readAuctionsConfig({
      ...emailLogin,
      AUCTIONS_RABBIT_URL: brokerUrl,
      AUCTIONS_MAIL_WORKER_TOKEN: token,
      AUCTIONS_DEALS_ORIGIN: 'https://deals.example.test',
      AUCTIONS_ORDER_LOOKUP_TOKEN: 'test-order-lookup-token-for-tests-only',
    }).messaging,
    { brokerUrl, mailWorkerToken: token },
  )
  assert.equal(readAuctionsConfig(production).emailChallenge, undefined)
  assert.equal(
    readAuctionsConfig({ ...emailLogin, NODE_ENV: 'development' }).messaging,
    undefined,
  )
})

test('editor simulator is local and inter-service authorization requires a credential pair', () => {
  const token = 'test-identity-token-with-more-than-thirty-two-characters'

  assert.throws(
    () =>
      readAuctionsConfig({
        NODE_ENV: 'production',
        AUCTIONS_DATABASE_URL: 'postgres://localhost/auctions',
        AUCTIONS_CATALOG_CURSOR_SECRET: 'catalog-cursor-secret-for-tests-only',
        AUCTIONS_LOCAL_IDP_SECRET: token,
      }),
    /AUCTIONS_LOCAL_IDP_SECRET/,
  )
  assert.throws(
    () => readDealsConfig({ DEALS_AUCTIONS_ORIGIN: 'http://localhost:3001' }),
    /DEALS_AUCTIONS_AUTH_TOKEN/,
  )
  assert.throws(
    () =>
      readDealsConfig({
        NODE_ENV: 'production',
        DEALS_DATABASE_URL: 'postgres://localhost/deals',
        DEALS_AUCTIONS_ORIGIN: 'http://localhost:3001',
        DEALS_AUCTIONS_AUTH_TOKEN: token,
      }),
    /DEALS_AUCTIONS_ORIGIN must be a URL with protocol https:/,
  )
})

test('Deals requires an origin without credentials, path, query, or fragment', () => {
  const readIdentityOrigin = (value: string) =>
    readDealsConfig({
      DEALS_AUCTIONS_ORIGIN: value,
      DEALS_AUCTIONS_AUTH_TOKEN: 'test-identity-token-with-32-characters',
    }).identity?.origin.origin

  for (const invalid of [
    'https://user:test-password@auctions.example.test',
    'https://auctions.example.test/path',
    'https://auctions.example.test/?query=1',
    'https://auctions.example.test/#fragment',
  ]) {
    assert.throws(
      () => readIdentityOrigin(invalid),
      /^Error: DEALS_AUCTIONS_ORIGIN must contain only an HTTP origin$/,
    )
  }

  assert.equal(
    readIdentityOrigin('http://auctions:3001'),
    'http://auctions:3001',
  )
  assert.equal(
    readIdentityOrigin('https://auctions.example.test:8443/'),
    'https://auctions.example.test:8443',
  )
})

test('both services validate service credentials before constructing HTTP headers', () => {
  const token = 'example-Service_token-with-32-characters'
  const readAuctions = (value: string) =>
    readAuctionsConfig({
      AUCTIONS_DATABASE_URL: 'postgres://localhost/auctions',
      AUCTIONS_WEB_ORIGIN: 'http://localhost:8080',
      AUCTIONS_AUTH_SECRET: 'local-auth-secret-with-at-least-32-characters',
      AUCTIONS_DEALS_AUTH_TOKEN: value,
    })

  const readDeals = (value: string) =>
    readDealsConfig({
      DEALS_AUCTIONS_ORIGIN: 'http://localhost:3001',
      DEALS_AUCTIONS_AUTH_TOKEN: value,
    })

  for (const invalid of [
    'too-short',
    token + ' ',
    token + '\n',
    token + '\nextra',
    token + 'я',
  ]) {
    assert.throws(
      () => readAuctions(invalid),
      /^Error: AUCTIONS_DEALS_AUTH_TOKEN must contain at least 32 Base64URL characters$/,
    )
    assert.throws(
      () => readDeals(invalid),
      /^Error: DEALS_AUCTIONS_AUTH_TOKEN must contain at least 32 Base64URL characters$/,
    )
  }

  assert.equal(readAuctions(token).identity?.dealsToken, token)
  assert.equal(readDeals(token).identity?.token, token)
})

test('auction fixture requires a local database and a valid boolean flag', () => {
  assert.equal(readAuctionsConfig({}).fixtureEnabled, false)
  assert.equal(
    readAuctionsConfig({ AUCTIONS_FOUNDATION_FIXTURE: 'false' }).fixtureEnabled,
    false,
  )
  assert.throws(
    () => readAuctionsConfig({ AUCTIONS_FOUNDATION_FIXTURE: 'yes' }),
    /AUCTIONS_FOUNDATION_FIXTURE must be true or false/,
  )
  assert.throws(
    () => readAuctionsConfig({ AUCTIONS_FOUNDATION_FIXTURE: 'true' }),
    /AUCTIONS_DATABASE_URL/,
  )
  assert.throws(
    () =>
      readAuctionsConfig({
        NODE_ENV: 'production',
        AUCTIONS_FOUNDATION_FIXTURE: 'true',
        AUCTIONS_DATABASE_URL: 'postgres://localhost/auctions',
      }),
    /AUCTIONS_FOUNDATION_FIXTURE/,
  )
  assert.equal(
    readAuctionsConfig({
      AUCTIONS_FOUNDATION_FIXTURE: 'true',
      AUCTIONS_DATABASE_URL: 'postgres://localhost/auctions',
    }).fixtureEnabled,
    true,
  )
})
