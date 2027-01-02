import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import { buildApp } from '../../services/auctions/src/app.js'
import { readConfig } from '../../services/auctions/src/config.js'
import type { ParticipationRow } from '../../services/auctions/src/modules/live/participation/participation.repository.js'
import { createParticipationService } from '../../services/auctions/src/modules/live/participation/participation.service.js'
import { getPostgresPool } from '../../services/auctions/src/plugins/postgres.js'

const lotId = randomUUID()
const buyerId = randomUUID()
const outcomeId = randomUUID()
const orderId = randomUUID()
const url = '/api/v1/lots/' + lotId + '/participation'
const headers = { cookie: '__Host-auction-session=' + 'a'.repeat(43) }
const orderLookup = {
  origin: new URL('https://deals.example.test'),
  token: randomUUID(),
}

const finalizedAt = '2027-01-01T10:01:00.123Z'
const payBy = '2027-01-04T10:01:00.123Z'
const open: ParticipationRow = {
  state: {
    lotId,
    lotVersion: 2,
    status: 'open',
    startPriceMinor: 5_000,
    bidStepMinor: 100,
    currentPriceMinor: null,
    endsAt: '2027-01-01T10:01:00.000Z',
    hardEndsAt: '2027-01-01T10:02:00.000Z',
    finalizedAt: null,
    publicReasonCode: null,
  },
  serverNow: new Date('2027-01-01T10:00:00.000Z'),
  auctionStatus: 'live',
  isSeller: false,
  isBlocked: false,
  isLeader: false,
  hasAcceptedBid: false,
  minQuotePriceMinor: null,
  latestBidRequestId: null,
  lockedDelivery: null,
  wonOutcomeId: null,
  payBy: null,
}

const leading: ParticipationRow = {
  ...open,
  state: { ...open.state, lotVersion: 3, currentPriceMinor: 5_000 },
  hasAcceptedBid: true,
  isLeader: true,
  latestBidRequestId: randomUUID(),
  lockedDelivery: {
    lotId,
    id: randomUUID(),
    pickupPoint: {
      id: randomUUID(),
      cityId: randomUUID(),
      city: 'Город',
      address: 'Дом 1',
    },
    priceMinor: 150,
    estimatedDays: 2,
    status: 'locked',
    expiresAt: null,
  },
}

const won: ParticipationRow = {
  ...leading,
  state: { ...leading.state, status: 'sold', lotVersion: 4, finalizedAt },
  serverNow: new Date(finalizedAt),
  auctionStatus: 'completed',
  wonOutcomeId: outcomeId,
  payBy: new Date(payBy),
}

async function setup(context: TestContext, rows: ParticipationRow[]) {
  const app = buildApp({
    databaseUrl: 'postgres://localhost/auctions',
    emailChallenge: { origin: 'https://auction.example', secret: randomUUID() },
    orderLookup,
  })

  context.after(() => app.close())
  await app.ready()
  context.mock.method(
    getPostgresPool(app),
    'query',
    async (sql: string, values: unknown[]) => {
      if (sql.includes('auctions.sessions')) {
        return { rows: [{ userId: buyerId }] }
      }

      assert.deepEqual(values, [lotId, buyerId])

      return { rows }
    },
  )

  return app
}

test('order lookup requires a dedicated credential and a secure production origin', () => {
  const env = {
    NODE_ENV: 'production',
    AUCTIONS_DATABASE_URL: 'postgres://localhost/auctions',
    AUCTIONS_CATALOG_CURSOR_SECRET: randomUUID(),
    AUCTIONS_AUTH_SECRET: randomUUID(),
    AUCTIONS_WEB_ORIGIN: 'https://auction.example.test',
    AUCTIONS_RABBIT_URL: 'amqps://rabbit.example.test/auction',
    AUCTIONS_MAIL_WORKER_TOKEN: randomUUID(),
    AUCTIONS_DEALS_AUTH_TOKEN: randomUUID(),
    AUCTIONS_DEALS_ORIGIN: orderLookup.origin.origin,
    AUCTIONS_ORDER_LOOKUP_TOKEN: orderLookup.token,
  }

  assert.deepEqual(readConfig(env).orderLookup, orderLookup)

  for (const invalid of [
    { AUCTIONS_DEALS_ORIGIN: 'http://deals.example.test' },
    { AUCTIONS_DEALS_ORIGIN: 'https://user:password@deals.example.test' },
    { AUCTIONS_DEALS_ORIGIN: 'https://deals.example.test/other' },
    {
      AUCTIONS_DEALS_ORIGIN: undefined,
      AUCTIONS_ORDER_LOOKUP_TOKEN: undefined,
    },
    { AUCTIONS_ORDER_LOOKUP_TOKEN: undefined },
    { AUCTIONS_ORDER_LOOKUP_TOKEN: 'short' },
    { AUCTIONS_ORDER_LOOKUP_TOKEN: env.AUCTIONS_DEALS_AUTH_TOKEN },
    { AUCTIONS_ORDER_LOOKUP_TOKEN: env.AUCTIONS_AUTH_SECRET },
  ]) {
    assert.throws(
      () => readConfig({ ...env, ...invalid }),
      /AUCTIONS_DEALS_ORIGIN|AUCTIONS_ORDER_LOOKUP_TOKEN/,
    )
  }
})

test('participation rejects an invalid lot or a caller-supplied identity and requires a session', async (context) => {
  const app = await setup(context, [])

  for (const [result, status] of [
    [await app.inject(url.replace(lotId, 'bad-id')), 400],
    [await app.inject({ url: url + '?buyerId=' + buyerId, headers }), 400],
    [await app.inject(url), 401],
    [await app.inject({ url, headers }), 404],
  ] as const) {
    assert.equal(result.statusCode, status)
    assert.equal(result.headers['cache-control'], 'private, no-store')
  }

  context.mock.method(getPostgresPool(app), 'query', async () => {
    throw new Error('Query read timeout')
  })
  const failure = await app.inject({ url, headers })
  assert.equal(failure.statusCode, 503)
  assert.equal(failure.json().code, 'SERVICE_UNAVAILABLE')
})

test('the latest decision, delivery lock and right to bid are independent', async () => {
  const read = (row: ParticipationRow) =>
    createParticipationService({ find: async () => row }, async () =>
      assert.fail('Unexpected order lookup'),
    ).get(lotId, buyerId)

  const first = await read(open)
  assert.equal(first.myStatus, 'not_participating')
  assert.equal(first.live.nextBidMinor, 5_000)
  assert.deepEqual(first.actions, ['choose_delivery'])
  const rejected = await read({
    ...open,
    minQuotePriceMinor: 0,
    latestBidRequestId: randomUUID(),
  })

  assert.equal(rejected.myStatus, 'not_participating')
  assert.equal(rejected.lockedDelivery, null)
  assert.deepEqual(rejected.actions, ['choose_delivery', 'bid'])
  const leader = await read(leading)
  assert.equal(leader.myStatus, 'leading')
  assert.deepEqual(leader.actions, ['bid'])
  const latestBidRequestId = randomUUID()
  const blocked = await read({
    ...leading,
    isBlocked: true,
    isLeader: false,
    latestBidRequestId,
  })

  assert.equal(blocked.myStatus, 'outbid')
  assert.equal(blocked.latestBidRequestId, latestBidRequestId)
  assert.deepEqual(blocked.lockedDelivery, leading.lockedDelivery)
  assert.deepEqual(blocked.actions, [])

  for (const row of [
    { ...open, isSeller: true },
    // Следующая цена помещается в целое число, но с шагом или доставкой уже нет.
    {
      ...leading,
      state: {
        ...leading.state,
        currentPriceMinor: Number.MAX_SAFE_INTEGER - 100,
      },
    },
    {
      ...leading,
      state: {
        ...leading.state,
        currentPriceMinor: Number.MAX_SAFE_INTEGER - 200,
      },
    },
    { ...leading, auctionStatus: 'paused' as const },
    { ...leading, serverNow: new Date('2027-01-01T10:01:00Z') },
  ]) {
    assert.deepEqual((await read(row)).actions, [])
  }

  const lost = await read({
    ...won,
    wonOutcomeId: null,
    payBy: null,
    isLeader: false,
  })

  assert.equal(lost.myStatus, 'lost')
  assert.equal(lost.orderAvailability, 'none')
  assert.equal(lost.payBy, null)
  const observer = await read({ ...open, state: won.state, latestBidRequestId })
  assert.equal(observer.myStatus, 'not_participating')
  assert.deepEqual(observer.actions, [])

  for (const status of ['cancelled', 'unsold'] as const) {
    const result = await read({
      ...open,
      state: {
        ...open.state,
        status,
        finalizedAt,
        publicReasonCode: status === 'cancelled' ? 'lot_withdrawn' : null,
      },
    })

    assert.equal(result.myStatus, status)
    assert.deepEqual(result.actions, [])
  }
})

test('only the winning outcome and actor are sent to Deals, with a bounded request and no session cookie', async (context) => {
  const app = await setup(context, [won])
  const request = context.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      orderId,
      payBy,
      privateDetails: 'private-value',
    }),
  )

  const result = await app.inject({ url, headers })
  assert.equal(result.statusCode, 200)
  assert.equal(result.headers['cache-control'], 'private, no-store')
  assert.equal(result.json().myStatus, 'won')
  assert.equal(result.json().orderAvailability, 'available')
  assert.equal(result.json().orderId, orderId)
  assert.equal(result.json().payBy, payBy)
  assert.deepEqual(result.json().lockedDelivery, won.lockedDelivery)
  assert.deepEqual(result.json().actions, ['open_order', 'contact_support'])

  for (const value of [
    buyerId,
    outcomeId,
    orderLookup.token,
    'private-value',
  ]) {
    assert.ok(!result.body.includes(value))
  }

  assert.equal(request.mock.callCount(), 1)
  const [endpoint, options] = request.mock.calls[0]!.arguments
  assert.equal(
    String(endpoint),
    'https://deals.example.test/internal/orders/lookup',
  )
  assert.equal(options?.method, 'POST')
  assert.equal(options?.redirect, 'error')
  assert.ok(options?.signal instanceof AbortSignal)
  assert.deepEqual(options.headers, {
    authorization: 'Bearer ' + orderLookup.token,
    'content-type': 'application/json',
  })
  assert.deepEqual(JSON.parse(String(options.body)), { outcomeId, buyerId })
})

test('pending orders, unavailable Deals and malformed answers preserve the win and its payment deadline', async (context) => {
  const app = await setup(context, [won])
  let answer = Response.json({ code: 'ORDER_NOT_FOUND' }, { status: 404 })
  context.mock.method(globalThis, 'fetch', async () => answer)
  const pending = (await app.inject({ url, headers })).json()
  assert.equal(pending.orderAvailability, 'preparing')
  assert.equal(pending.orderId, null)
  assert.equal(pending.payBy, payBy)

  for (answer of [
    Response.json({ code: 'NOT_FOUND' }, { status: 404 }),
    new Response(null, { status: 404 }),
    new Response(orderLookup.token, { status: 403 }),
    new Response(null, { status: 503 }),
    new Response('not json'),
    Response.json({ orderId: 'invalid-id', payBy }),
    Response.json({ orderId, payBy: finalizedAt }),
    Response.json({ orderId }),
    Response.error(),
  ]) {
    const result = await app.inject({ url, headers })
    assert.equal(result.statusCode, 200)
    assert.deepEqual(result.json(), {
      ...pending,
      orderAvailability: 'temporarily_unavailable',
    })
  }

  context.mock.method(globalThis, 'fetch', async () => {
    throw new DOMException('Timed out', 'TimeoutError')
  })
  const timedOut = await app.inject({ url, headers })
  assert.deepEqual(timedOut.json(), {
    ...pending,
    orderAvailability: 'temporarily_unavailable',
  })
})
