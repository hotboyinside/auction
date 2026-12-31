import assert from 'node:assert/strict'
import test from 'node:test'
import { buildApp } from '../../services/auctions/src/app.js'
import { getPostgresPool } from '../../services/auctions/src/plugins/postgres.js'
import { auctionPath } from '../fixture.js'

const databaseUrl = 'postgres://test@127.0.0.1:5432/auctions'
const lotId = '50000000-0000-4000-8000-000000000002'
const url =
  '/api/v1/lots/' + lotId + '/bid-requests/50000000-0000-4000-8000-000000000004'

const deliveryQuoteId = '50000000-0000-4000-8000-000000000003'

test('bid routes validate the original amount, path and payload before authorization', async (context) => {
  const app = buildApp({
    databaseUrl,
    emailChallenge: {
      origin: 'https://auction.example',
      secret: 'test-secret-for-bid-requests',
    },
  })

  context.after(() => app.close())
  await app.ready()
  const query = context.mock.method(getPostgresPool(app), 'query', async () => {
    throw new Error('Unexpected database query')
  })

  const headers = { 'content-type': 'application/json' }

  for (const amount of [
    '"1"',
    '-1',
    '1.01',
    '9007199254740991.1',
    '1e-500',
    '9007199254740992',
  ]) {
    const payload = `{"amountMinor":${amount},"deliveryQuoteId":"${deliveryQuoteId}"}`
    const response = await app.inject({ method: 'PUT', url, headers, payload })
    assert.equal(response.statusCode, 400)
    assert.equal(response.json().code, 'INVALID_REQUEST')
    assert.equal(response.headers['cache-control'], 'private, no-store')
  }

  for (const payload of [
    { deliveryQuoteId },
    { amountMinor: 1 },
    { deliveryQuoteId, amountMinor: 1, buyerId: lotId },
  ]) {
    assert.equal(
      (await app.inject({ method: 'PUT', url, payload })).statusCode,
      400,
    )
  }

  assert.equal((await app.inject(url + '0')).statusCode, 400)

  for (const response of [
    await app.inject(url),
    await app.inject({
      method: 'PUT',
      url,
      headers,
      payload: `{"amountMinor":1e2,"deliveryQuoteId":"${deliveryQuoteId}"}`,
    }),
  ]) {
    assert.equal(response.statusCode, 401)
    assert.equal(response.json().code, 'SESSION_REQUIRED')
    assert.equal(response.headers['cache-control'], 'private, no-store')
  }

  assert.equal(query.mock.callCount(), 0)
})

test('a public snapshot does not query the fixture when it is disabled', async (context) => {
  const app = buildApp({ databaseUrl })
  context.after(() => app.close())
  await app.ready()
  const query = context.mock.method(
    getPostgresPool(app),
    'query',
    async (sql: string) => {
      assert.match(sql, /auctions\.auction_events/)
      assert.doesNotMatch(sql, /foundation\./)

      return { rows: [] }
    },
  )

  const response = await app.inject(auctionPath + '/snapshot')
  assert.equal(response.statusCode, 404)
  assert.equal(response.json().title, 'Auction not found')
  assert.equal(query.mock.callCount(), 1)
})

test('only the author sees the stored decision and the current public lot after another bid', async (context) => {
  const app = buildApp({
    databaseUrl,
    emailChallenge: {
      origin: 'https://auction.example',
      secret: 'test-secret-for-bid-requests',
    },
  })

  context.after(() => app.close())
  await app.ready()
  const buyerId = '50000000-0000-4000-8000-000000000005'
  const headers = { cookie: '__Host-auction-session=' + 'a'.repeat(43) }
  let userId = buyerId
  const decidedAt = new Date('2026-12-10T16:00:00.000Z')
  const decision = {
    buyerId,
    lotId,
    deliveryQuoteId,
    bidRequestId: url.split('/').at(-1),
    amountMinor: 300_000,
    lotVersion: 3,
    decidedAt,
    rejectionCode: 'PRICE_CHANGED',
    serverNow: decidedAt,
    state: {
      lotId,
      lotVersion: 4,
      status: 'open',
      currentPriceMinor: 310_000,
      startPriceMinor: 300_000,
      bidStepMinor: 10_000,
      endsAt: '2026-12-10T16:01:30.000Z',
      hardEndsAt: '2026-12-10T16:05:00.000Z',
    },
  }

  context.mock.method(getPostgresPool(app), 'query', async (sql: string) => {
    if (sql.includes('auctions.sessions')) {
      return { rows: [{ userId }] }
    }

    assert.match(sql, /auctions\.bid_requests/)

    return { rows: [decision] }
  })

  const result = await app.inject({ url, headers })
  assert.equal(result.statusCode, 200)
  assert.deepEqual(result.json().decision, {
    id: decision.bidRequestId,
    lotId,
    amountMinor: 300_000,
    lotVersion: 3,
    decidedAt: decidedAt.toISOString(),
    outcome: 'rejected',
    reason: 'PRICE_CHANGED',
  })
  assert.equal(result.json().current.nextBidMinor, 320_000)
  assert.equal(result.json().current.lotVersion, 4)
  assert.ok(!result.body.includes(deliveryQuoteId))
  assert.ok(!result.body.includes(buyerId))

  userId = '50000000-0000-4000-8000-000000000006'
  const foreign = await app.inject({ url, headers })
  assert.equal(foreign.statusCode, 404)
  assert.equal(foreign.json().code, 'BID_REQUEST_NOT_FOUND')
})
