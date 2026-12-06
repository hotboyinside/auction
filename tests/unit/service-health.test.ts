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
