import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { buildApp } from '../../services/auctions/src/app.js'
import type { QuoteRow } from '../../services/auctions/src/modules/delivery/delivery.repository.js'
import { prepareDeliveryForBid } from '../../services/auctions/src/modules/delivery/delivery.service.js'
import { getPostgresPool } from '../../services/auctions/src/plugins/postgres.js'

const databaseUrl = 'postgres://test@127.0.0.1:5432/auctions'
const cities = '/api/v1/shipping-cities'
const lot = '/api/v1/lots/' + randomUUID()
const options = lot + '/delivery-options'
const quotes = lot + '/delivery-quotes'
const cityId = randomUUID()

test('a quote is valid up to the last millisecond only for unchanged delivery terms', async () => {
  const pickupPoint = {
    id: randomUUID(),
    cityId,
    city: 'Москва',
    address: 'Тверская, 1',
  }

  const quote: QuoteRow = {
    id: randomUUID(),
    lotId: randomUUID(),
    pickupPoint,
    priceMinor: 0,
    estimatedDays: 2,
    createdAt: new Date('2026-01-01T10:00:00.001Z'),
    expiresAt: new Date('2026-01-01T10:15:00.001Z'),
    lockedAt: null,
  }

  const input = {
    buyerId: randomUUID(),
    lotId: quote.lotId,
    deliveryQuoteId: quote.id,
  }

  const option = { point: pickupPoint, priceMinor: 0, estimatedDays: 2 }
  let now = new Date(quote.expiresAt.getTime() - 1)
  let current: typeof option | null = option
  let isAvailable = true
  const client = {
    async query(sql: string, values: unknown[]) {
      if (sql.includes('lock_bid_pickup_point')) {
        assert.deepEqual(values, [pickupPoint.id, cityId])

        return { rows: [{ isAvailable }] }
      }

      if (sql.includes('clock_timestamp()')) {
        return { rows: [{ now }] }
      }

      if (sql.includes('FROM auctions.delivery_quotes')) {
        const matches =
          values[2] === null ? quote.lockedAt !== null : values[2] === quote.id

        return { rows: matches ? [quote] : [] }
      }

      return { rows: [current ?? { point: null }] }
    },
  } as unknown as Parameters<typeof prepareDeliveryForBid>[0]

  const { quote: valid, decidedAt } = await prepareDeliveryForBid(client, input)
  assert.equal(decidedAt, now)
  assert.equal(valid?.status, 'quoted')
  assert.equal(valid?.expiresAt, quote.expiresAt.toISOString())
  assert.equal(valid?.priceMinor, 0)

  for (now of [new Date(quote.createdAt.getTime() - 1), quote.expiresAt]) {
    const decision = await prepareDeliveryForBid(client, input)
    assert.equal(decision.quote, null)
    assert.equal(await decision.lock(), null)
  }

  now = quote.createdAt
  assert.deepEqual((await prepareDeliveryForBid(client, input)).quote, valid)

  for (current of [
    { ...option, priceMinor: 1 },
    { ...option, estimatedDays: 3 },
    { ...option, point: { ...pickupPoint, address: 'Тверская, 2' } },
    null,
  ]) {
    assert.equal((await prepareDeliveryForBid(client, input)).quote, null)
  }

  current = option
  isAvailable = false
  assert.equal((await prepareDeliveryForBid(client, input)).quote, null)
  quote.lockedAt = quote.createdAt
  now = new Date(quote.expiresAt.getTime() + 1)
  const locked = await prepareDeliveryForBid(client, input)
  assert.equal(locked.quote?.status, 'locked')
  assert.equal(locked.quote?.expiresAt, null)
  assert.deepEqual(await locked.lock(), locked.quote)
})

test('delivery lists validate guest queries without authentication or database access', async (context) => {
  const app = buildApp({ databaseUrl })
  context.after(() => app.close())
  await app.ready()
  const query = context.mock.method(getPostgresPool(app), 'query', async () => {
    throw Object.assign(new Error('private database details'), {
      code: 'ECONNREFUSED',
    })
  })

  for (const url of [
    cities + '?q=',
    cities + '?q=%00',
    cities + '?q=' + 'a'.repeat(81),
    cities + '?q=a&q=b',
    cities + '?cursor=invalid',
    cities + '?limit=0',
    options,
    options + '?cityId=invalid',
    options + '?cityId=' + cityId + '&priceMinor=10',
    options + '?cityId=' + cityId + '&limit=101',
    options + '?cityId=' + cityId + '&cursor=invalid',
    '/api/v1/lots/invalid/delivery-options?cityId=' + cityId,
  ]) {
    const response = await app.inject(url)
    assert.equal(response.statusCode, 400, url)
    assert.equal(response.json().code, 'INVALID_REQUEST')
    assert.equal(response.headers['cache-control'], 'no-store')
  }

  assert.equal(query.mock.callCount(), 0)

  for (const url of [
    cities + '?q=' + 'a'.repeat(80),
    options + '?cityId=' + cityId,
  ]) {
    const response = await app.inject(url)
    assert.equal(response.statusCode, 503)
    assert.equal(response.json().code, 'SERVICE_UNAVAILABLE')
    assert.equal(response.headers['cache-control'], 'no-store')
    assert.ok(!response.body.includes('private database details'))
  }

  assert.equal(
    (await app.inject({ method: 'POST', url: quotes })).statusCode,
    404,
  )
})

test('delivery quote creation accepts only a pickup point, requires a key and protects personal data', async (context) => {
  const app = buildApp({
    databaseUrl,
    emailChallenge: {
      origin: 'https://auction.example',
      secret: 'delivery-quote-route-validation-secret',
    },
  })

  context.after(() => app.close())

  const request = {
    method: 'POST',
    url: quotes,
    headers: { 'idempotency-key': randomUUID() },
    payload: { pickupPointId: randomUUID() },
  } as const

  for (const invalid of [
    { ...request, headers: {} },
    { ...request, headers: { 'idempotency-key': 'bad' } },
    { ...request, payload: {} },
    { ...request, payload: { pickupPointId: 'bad' } },
    { ...request, payload: { ...request.payload, priceMinor: 0 } },
    { ...request, payload: { ...request.payload, buyerId: randomUUID() } },
  ]) {
    const response = await app.inject(invalid)
    assert.equal(response.statusCode, 400)
    assert.equal(response.json().code, 'INVALID_REQUEST')
    assert.equal(response.headers['cache-control'], 'private, no-store')
  }

  const guest = await app.inject(request)
  assert.equal(guest.statusCode, 401)
  assert.equal(guest.json().code, 'SESSION_REQUIRED')
  assert.equal(guest.headers['cache-control'], 'private, no-store')
})
