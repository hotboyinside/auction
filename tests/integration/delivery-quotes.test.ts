import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import type { components } from '../../packages/api-client/src/types.js'
import { createBuyerSession } from '../auth-fixture.js'
import { approve, publish, read } from '../catalog-fixture.js'
import { runFixtureSql } from '../fixture.js'
import { get, problem, write } from '../listing-fixture.js'
import { sellerCityId } from '../seller-fixture.js'
import { isStorageEnabled } from '../storage-fixture.js'

type Schemas = components['schemas']
type Quote = Schemas['DeliveryQuote']
const cities = '/api/v1/shipping-cities'
const lots = '/api/v1/lots/'
const otherCityId = '60000000-0000-4000-8000-000000000002'

async function readQuote(response: Response, status: number): Promise<Quote> {
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)

  return response.json()
}

test('shipping city names match the quote and API length limits', () => {
  const insertCity = (length: number) =>
    runFixtureSql(
      `BEGIN;
       INSERT INTO auctions.shipping_cities (id, name)
       VALUES (:'id', repeat('Я', ${length})) RETURNING char_length(name);
       ROLLBACK;`,
      'id',
      randomUUID(),
    )

  assert.equal(insertCity(1), '1')
  assert.equal(insertCity(100), '100')
  assert.throws(() => insertCity(0), /shipping_cities_name_length/)
  assert.throws(() => insertCity(101), /shipping_cities_name_length/)
})

test('shipping city search is public and cursors belong to their filters', async () => {
  const page = await read<Schemas['ShippingCityPage']>(cities + '?q=моск')
  assert.deepEqual(page.data, [{ id: sellerCityId, name: 'Москва' }])
  const literal = await read<Schemas['ShippingCityPage']>(cities + '?q=%25')
  assert.deepEqual(literal.data, [])

  const first = await read<Schemas['ShippingCityPage']>(cities + '?limit=1')
  const cursor = first.pagination.nextCursor
  assert.ok(cursor)
  const next = await read<Schemas['ShippingCityPage']>(
    cities + '?limit=1&cursor=' + cursor,
  )

  assert.notEqual(first.data[0]?.id, next.data[0]?.id)
  await problem(
    await get(cities + '?q=моск&cursor=' + cursor),
    400,
    'INVALID_REQUEST',
  )
  await problem(await get(cities + '?limit=101'), 400, 'INVALID_REQUEST')
  await problem(
    await get(lots + randomUUID() + '/delivery-options?cityId=' + sellerCityId),
    404,
    'NOT_FOUND',
  )
})

test(
  'published delivery options, personal quotes and atomic bid selection',
  { skip: !isStorageEnabled, timeout: 60_000 },
  async () => {
    const { editor, selected } = await approve()
    const { path } = await publish(editor, [selected])
    const queue = await read<Schemas['LotSummaryPage']>(path + '/lots')
    const lotId = queue.data[0]?.id
    assert.ok(lotId)
    const options = lots + lotId + '/delivery-options'
    const quotes = lots + lotId + '/delivery-quotes'
    const byCity = options + '?cityId='
    const available = byCity + sellerCityId
    const first = await read<Schemas['DeliveryOptionPage']>(
      available + '&limit=1',
    )

    const cursor = first.pagination.nextCursor
    assert.ok(cursor)
    const more = await read<Schemas['DeliveryOptionPage']>(
      available + '&limit=1&cursor=' + cursor,
    )

    const point = first.data[0]?.point
    const other = more.data[0]?.point
    assert.ok(point && other)
    assert.notEqual(point.id, other.id)
    assert.equal(point.cityId, sellerCityId)
    assert.deepEqual(first.data, [
      { point, priceMinor: 40_000, estimatedDays: 2 },
    ])
    const noRoute = await read<Schemas['DeliveryOptionPage']>(
      byCity + otherCityId,
    )

    assert.deepEqual(noRoute.data, [])
    await problem(
      await get(byCity + otherCityId + '&cursor=' + cursor),
      400,
      'INVALID_REQUEST',
    )
    await problem(await get(options), 400, 'INVALID_REQUEST')

    const buyer = createBuyerSession()
    const body = { pickupPointId: point.id }
    const change = { pickupPointId: other.id }
    const post = (payload: unknown, key = randomUUID()) =>
      write(quotes, 'POST', buyer, payload, undefined, key)

    await problem(
      await write(quotes, 'POST', { ...buyer, cookie: '' }, body),
      401,
      'SESSION_REQUIRED',
    )
    await problem(
      await write(quotes, 'POST', { ...buyer, csrfToken: 'bad' }, body),
      403,
      'FORBIDDEN',
    )
    await problem(
      await post({ ...body, priceMinor: 0 }),
      400,
      'INVALID_REQUEST',
    )
    await problem(
      await post({ pickupPointId: '62000000-0000-4000-8000-000000000003' }),
      422,
      'VALIDATION_FAILED',
    )
    await problem(
      await write(
        lots + randomUUID() + '/delivery-quotes',
        'POST',
        buyer,
        body,
      ),
      404,
      'NOT_FOUND',
    )

    const key = randomUUID()
    const responses = await Promise.all([post(body, key), post(body, key)])
    const [replay, created] = responses.sort((a, b) => a.status - b.status)
    assert.ok(created && replay)
    const original = await readQuote(created, 201)
    assert.deepEqual(await readQuote(replay, 200), original)
    assert.ok(original.expiresAt && Date.parse(original.expiresAt) > Date.now())
    assert.deepEqual(original, {
      id: original.id,
      lotId,
      pickupPoint: point,
      priceMinor: 40_000,
      estimatedDays: 2,
      status: 'quoted',
      expiresAt: original.expiresAt,
    })
    await problem(await post(change, key), 409, 'IDEMPOTENCY_KEY_REUSED')

    // Имитируем изменение проверенного тарифа до первой ставки только у этого лота.
    runFixtureSql(
      `UPDATE auctions.lots SET details = jsonb_set(details, '{destinations,0,priceMinor}', '45000')
        WHERE id = :'id';`,
      'id',
      lotId,
    )
    assert.deepEqual(await readQuote(await post(body, key), 200), original)
    const current = await readQuote(await post(body), 201)
    const alternative = await readQuote(await post(change), 201)
    assert.equal(current.priceMinor, 45_000)
    assert.notEqual(current.id, original.id)

    execFileSync(
      'docker',
      [
        'compose',
        'exec',
        '-T',
        'auctions',
        'node',
        'tests/integration/fixtures/delivery-bid.mjs',
        buyer.userId,
        JSON.stringify(original),
        JSON.stringify(current),
        JSON.stringify(alternative),
      ],
      { timeout: 15_000 },
    )

    const lockedId = runFixtureSql(
      "SELECT id FROM auctions.delivery_quotes WHERE lot_id = :'id' AND locked_at IS NOT NULL;",
      'id',
      lotId,
    )

    assert.ok(lockedId === current.id || lockedId === alternative.id)
    const locked = lockedId === current.id ? current : alternative
    const anotherPoint = lockedId === current.id ? change : body
    assert.deepEqual(
      await readQuote(
        await post({ pickupPointId: locked.pickupPoint.id }),
        200,
      ),
      {
        ...locked,
        status: 'locked',
        expiresAt: null,
      },
    )
    await problem(await post(anotherPoint), 409, 'DELIVERY_SELECTION_LOCKED')
    const secondBuyer = createBuyerSession()
    const personal = await readQuote(
      await write(quotes, 'POST', secondBuyer, anotherPoint, undefined, key),
      201,
    )

    assert.equal(personal.status, 'quoted')
    assert.notEqual(personal.id, lockedId)

    const removal = await write(
      '/api/v1/editor/lots/' + lotId + '/withdrawals',
      'POST',
      editor,
      { expectedLotVersion: 1, reason: 'Проверка снятого лота' },
    )

    assert.equal(removal.status, 201)
    await removal.body?.cancel()
    assert.deepEqual(
      (await read<Schemas['DeliveryOptionPage']>(available)).data,
      [],
    )
    await problem(
      await write(quotes, 'POST', secondBuyer, body),
      422,
      'VALIDATION_FAILED',
    )
  },
)
