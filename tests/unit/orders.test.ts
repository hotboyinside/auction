import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import { contactSchema } from '../../apps/web/src/components/orders/OrderSummary/ContactForm.schema.js'
import { buildApp } from '../../services/deals/src/app.js'
import { readConfig } from '../../services/deals/src/config.js'
import type { OrderRow } from '../../services/deals/src/modules/orders/orders.repository.js'
import type { OrdersOptions } from '../../services/deals/src/routes/orders.routes.js'

const lookupToken = 'lookup-' + randomUUID()
const cursorSecret = 'cursor-' + randomUUID()
const identityToken = 'identity-' + randomUUID()

test('order configuration is complete, isolated and uses TLS in production', () => {
  const env = {
    NODE_ENV: 'production',
    DEALS_DATABASE_URL: 'postgres://db/deals',
    DEALS_AUCTIONS_ORIGIN: 'https://auctions',
    DEALS_AUCTIONS_AUTH_TOKEN: identityToken,
    DEALS_RABBIT_URL: 'amqps://rabbit/deals',
    DEALS_ORDER_LOOKUP_TOKEN: lookupToken,
    DEALS_CURSOR_SECRET: cursorSecret,
  }

  assert.deepEqual(readConfig(env).orders, {
    brokerUrl: env.DEALS_RABBIT_URL,
    lookupToken,
    cursorSecret,
  })
  assert.throws(
    () => readConfig({ ...env, DEALS_CURSOR_SECRET: undefined }),
    /DEALS_CURSOR_SECRET/,
  )
  assert.throws(
    () => readConfig({ ...env, DEALS_ORDER_LOOKUP_TOKEN: identityToken }),
    /distinct/,
  )
  assert.throws(
    () => readConfig({ ...env, DEALS_RABBIT_URL: 'amqp://rabbit/deals' }),
    /amqps/,
  )
})

const row: OrderRow = {
  id: randomUUID(),
  auctionId: randomUUID(),
  lotId: randomUUID(),
  buyerId: randomUUID(),
  sellerId: randomUUID(),
  sellerAccountId: randomUUID(),
  version: 1,
  currency: 'RUB',
  lotPriceMinor: 12345,
  deliveryMinor: 100,
  totalMinor: 12445,
  finalizedAt: new Date('2027-01-01T10:00:00Z'),
  payBy: new Date('2027-01-04T10:00:00Z'),
  isBeforeDeadline: true,
  status: 'awaiting_payment',
  paymentStatus: 'unpaid',
  deliveryPoint: {
    id: randomUUID(),
    cityId: randomUUID(),
    city: 'Город',
    address: 'Адрес',
  },
  fulfillmentContact: { recipientName: 'Получатель', recipientPhone: '1234' },
}

const orderUrl = '/api/v1/orders/' + row.id
type Actor = Awaited<
  ReturnType<ReturnType<typeof buildApp>['authorizeSession']>
>
const buyer: Actor = {
  userId: row.buyerId,
  roles: ['buyer', 'seller'],
  hasEditorMfa: false,
}

function setup(context: TestContext, records: OrderRow[] = [row]) {
  const writes: unknown[] = []
  const pool = {
    query: async () => ({ rows: records }),
    connect: async () => ({
      query: async (sql: string, values: unknown[]) => {
        if (sql.includes('FROM deals.orders')) {
          return { rows: records, rowCount: records.length }
        }

        if (sql.startsWith('UPDATE deals.orders')) {
          writes.push(JSON.parse(String(values[1])))

          return { rows: [], rowCount: records[0]?.isBeforeDeadline ? 1 : 0 }
        }

        return { rows: [] }
      },
      release: () => undefined,
    }),
  }

  const app = buildApp({
    identity: {
      origin: new URL('https://auctions.example.test'),
      token: identityToken,
    },
    orders: {
      pool: pool as unknown as OrdersOptions['pool'],
      cursorSecret,
      lookupToken,
    },
  })

  context.after(() => app.close())
  const put = (payload: object, version = '"v1"') =>
    app.inject({
      method: 'PUT',
      url: orderUrl + '/fulfillment-contact',
      payload,
      headers: {
        'idempotency-key': randomUUID(),
        ...(version ? { 'if-match': version } : {}),
      },
    })

  return { app, pool, put, writes }
}

test('buyer, seller and editor see separate order projections, even with multiple roles', async (context) => {
  const { app } = setup(context)
  const guest = await app.inject(orderUrl)
  assert.equal(guest.statusCode, 401)
  assert.equal(guest.headers['cache-control'], 'private, no-store')
  let actor = buyer
  context.mock.method(app, 'authorizeSession', async () => actor)
  const purchase = await app.inject(orderUrl)
  assert.equal(purchase.statusCode, 200)
  assert.equal(purchase.headers.etag, '"v1"')
  assert.deepEqual(purchase.json().fulfillmentContact, row.fulfillmentContact)
  assert.deepEqual(purchase.json().deliveryPoint, row.deliveryPoint)
  assert.deepEqual(purchase.json().actions, [
    'set_fulfillment_contact',
    'contact_support',
  ])
  assert.equal(
    (await app.inject(orderUrl + '?perspective=seller')).statusCode,
    404,
  )
  assert.equal(
    (await app.inject(orderUrl + '?perspective=editor')).statusCode,
    403,
  )
  actor = { ...buyer, userId: row.sellerId }
  assert.equal((await app.inject(orderUrl)).statusCode, 404)
  actor = { ...buyer, userId: row.sellerAccountId }
  const sale = await app.inject(orderUrl)
  assert.equal(sale.statusCode, 200)
  assert.notEqual(sale.headers.etag, purchase.headers.etag)
  assert.equal(sale.json().view, 'seller')
  assert.equal(sale.json().dispatch, null)
  assert.doesNotMatch(
    sale.body,
    /buyerId|deliveryPoint|fulfillmentContact|Получатель/,
  )
  actor = { ...buyer, roles: ['buyer', 'editor'], hasEditorMfa: true }
  assert.equal((await app.inject(orderUrl)).json().view, 'buyer')
  const editor = await app.inject(orderUrl + '?perspective=editor')
  assert.equal(editor.statusCode, 200)
  assert.notEqual(editor.headers.etag, purchase.headers.etag)
  assert.notEqual(editor.headers.etag, sale.headers.etag)
  assert.equal(editor.json().buyerId, row.buyerId)
  assert.equal(editor.json().sellerId, row.sellerId)
  assert.doesNotMatch(
    editor.body,
    /deliveryPoint|fulfillmentContact|Получатель/,
  )
  actor = { ...buyer, roles: ['editor'], hasEditorMfa: false }
  assert.equal(
    (await app.inject(orderUrl + '?perspective=editor')).statusCode,
    403,
  )
})

test('seller account retains its sales during review without gaining other roles', async (context) => {
  const { app } = setup(context)
  let actor: Actor = { ...buyer, userId: row.sellerAccountId, roles: ['buyer'] }
  context.mock.method(app, 'authorizeSession', async () => actor)
  const url = orderUrl + '?perspective=seller'
  const sale = await app.inject(url)
  assert.equal(sale.statusCode, 200)
  assert.equal(sale.json().view, 'seller')
  assert.doesNotMatch(sale.body, /buyerId|deliveryPoint|fulfillmentContact/)
  assert.deepEqual((await app.inject(orderUrl)).json(), sale.json())
  const page = await app.inject('/api/v1/me/orders?perspective=seller')
  assert.deepEqual(page.json().data, [sale.json()])
  assert.equal(
    (await app.inject(orderUrl + '?perspective=buyer')).statusCode,
    404,
  )
  assert.equal(
    (await app.inject(orderUrl + '?perspective=editor')).statusCode,
    403,
  )
  actor = { ...actor, userId: randomUUID() }
  assert.equal((await app.inject(url)).statusCode, 404)
})

test('list rejects cursor reuse across accounts, roles or modified payloads', async (context) => {
  const { app } = setup(context, [row, { ...row, id: randomUUID() }])
  let actor = buyer
  context.mock.method(app, 'authorizeSession', async () => actor)
  const path = '/api/v1/me/orders'
  const url = path + '?perspective=buyer&limit=1'
  const first = await app.inject(url)
  assert.equal(first.statusCode, 200)
  assert.equal(first.json().data.length, 1)
  const cursor = first.json().pagination.nextCursor
  assert.ok(cursor)
  assert.equal((await app.inject(url + '&cursor=' + cursor)).statusCode, 200)

  for (const invalid of [
    path,
    path + '?perspective=editor',
    path + '?perspective=buyer&limit=101',
    path + '?perspective=seller&cursor=' + cursor,
    url + '&cursor=' + cursor + 'a',
  ]) {
    assert.equal((await app.inject(invalid)).statusCode, 400)
  }

  actor = { ...buyer, userId: randomUUID() }
  assert.equal((await app.inject(url + '&cursor=' + cursor)).statusCode, 400)
})

test('lookup only authenticates with its own credential and returns no personal fields', async (context) => {
  const { app, pool } = setup(context)
  const query = context.mock.method(pool, 'query', async () => ({
    rows: [{ ...row, orderId: row.id }],
  }))

  const payload = { outcomeId: randomUUID(), buyerId: row.buyerId }
  const lookup = (token: string) =>
    app.inject({
      method: 'POST',
      url: '/internal/orders/lookup',
      headers: { authorization: 'Bearer ' + token },
      payload,
    })

  assert.equal((await lookup(identityToken)).statusCode, 403)
  assert.equal(query.mock.callCount(), 0)
  const response = await lookup(lookupToken)
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), {
    orderId: row.id,
    payBy: row.payBy.toISOString(),
  })
  query.mock.mockImplementation(async () => ({ rows: [] }))
  const missing = await lookup(lookupToken)
  assert.equal(missing.statusCode, 404)
  assert.equal(missing.json().code, 'ORDER_NOT_FOUND')
  query.mock.mockImplementation(async () => {
    throw Object.assign(new Error('private data'), { code: 'ECONNREFUSED' })
  })
  const failed = await lookup(lookupToken)
  assert.equal(failed.statusCode, 503)
  assert.doesNotMatch(failed.body, /private data/)
})

test('contact checks schema, version and renewed buyer session before writing', async (context) => {
  const { app, put, writes } = setup(context)
  const session = context.mock.method(
    app,
    'authorizeSession',
    async () => buyer,
  )

  for (const payload of [
    {},
    { recipientName: 1 },
    { recipientName: 'Имя', recipientPhone: '' },
    { recipientName: 'Имя', deliveryMinor: 0 },
  ]) {
    const response = await put(payload)
    assert.equal(response.statusCode, 400, response.body)
  }

  assert.equal(session.mock.callCount(), 0)
  const contact = { recipientName: '  Имя  ' }
  assert.equal((await put(contact, '')).statusCode, 428)
  const stale = await put(contact, '"v2"')
  assert.equal(stale.statusCode, 412)
  assert.equal(stale.headers.etag, '"v1"')
  assert.equal((await put(contact)).statusCode, 200)
  assert.deepEqual(writes, [{ recipientName: 'Имя', recipientPhone: null }])
  session.mock.mockImplementationOnce(async () => buyer)
  session.mock.mockImplementation(async () => ({
    ...buyer,
    userId: randomUUID(),
  }))
  assert.equal((await put(contact)).statusCode, 404)
  assert.equal(writes.length, 1)
})

test('elapsed deadline disables contact edits without cancelling the order', async (context) => {
  const records = [{ ...row }]
  const { app, put, writes } = setup(context, records)
  context.mock.method(app, 'authorizeSession', async () => buyer)
  const before = await app.inject(orderUrl)
  records[0] = { ...row, isBeforeDeadline: false }
  const after = await app.inject(orderUrl)
  assert.deepEqual(after.json().actions, ['contact_support'])
  assert.deepEqual(after.json().order, before.json().order)
  assert.notEqual(after.headers.etag, before.headers.etag)
  const contact = { recipientName: 'Имя' }
  const stale = await put(contact, String(before.headers.etag))
  assert.equal(stale.statusCode, 412)
  assert.equal(stale.headers.etag, after.headers.etag)
  const write = await put(contact, String(after.headers.etag))
  assert.equal(write.statusCode, 409)
  assert.equal(write.json().code, 'STATE_CONFLICT')
  assert.equal(write.headers.etag, after.headers.etag)
  assert.deepEqual(writes, [])
})

test('deadline during session recheck invalidates both current and stale If-Match values', async (context) => {
  const records = [{ ...row, version: 2 }]
  const { app, put, writes } = setup(context, records)
  const session = context.mock.method(
    app,
    'authorizeSession',
    async () => buyer,
  )

  for (const tag of ['"v1"', '"v2"']) {
    records[0] = { ...row, version: 2 }
    session.mock.mockImplementationOnce(async () => {
      records[0] = { ...row, version: 2, isBeforeDeadline: false }

      return buyer
    }, session.mock.callCount() + 1)
    const stale = await put({ recipientName: 'Имя' }, tag)
    assert.equal(stale.statusCode, 412)
    assert.equal(stale.headers.etag, (await app.inject(orderUrl)).headers.etag)
  }

  assert.deepEqual(writes, [])
})

test('contact form and HTTP validation agree on boundaries, blank values and Unicode', async (context) => {
  const { app, put } = setup(context)
  context.mock.method(app, 'authorizeSession', async () => buyer)

  for (const [recipientName, recipientPhone, expected] of [
    ['Имя', '', 200],
    ['  Имя  ', ' +7 (000) ', 200],
    ['𐐀'.repeat(160), '9'.repeat(40), 200],
    ['𐐀'.repeat(161), '', 400],
    ['Имя', '9'.repeat(41), 400],
    ['', '', 400],
    ['  ', '', 422],
    ['Имя', '  ', 422],
    ['x\u0000', '', 422],
    ['Имя', 'x\u0000', 422],
    ['x\ud800', '', 422],
    ['Имя', 'x\ud800', 422],
  ] as const) {
    const form = contactSchema.safeParse({ recipientName, recipientPhone })
    assert.equal(form.success, expected === 200)
    const response = await put({
      recipientName,
      recipientPhone: recipientPhone || null,
    })

    assert.equal(response.statusCode, expected, response.body)
  }
})

test('identity transport failures, invalid responses and service credential errors fail closed', async (context) => {
  const { app, pool } = setup(context)
  const query = context.mock.method(pool, 'query')
  const fetchIdentity = context.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> => {
      throw new Error(identityToken)
    },
  )

  for (const upstream of [
    undefined,
    new Response('broken json'),
    Response.json({ ...buyer, hasEditorMfa: true }),
    Response.json(
      { code: 'SERVICE_AUTH_FAILED', detail: identityToken },
      { status: 403 },
    ),
    new Response(identityToken, { status: 500 }),
  ]) {
    if (upstream) {
      fetchIdentity.mock.mockImplementation(async () => upstream)
    }

    const response = await app.inject({
      url: orderUrl,
      headers: { cookie: 'session=private-cookie' },
    })

    assert.equal(response.statusCode, 503)
    assert.equal(response.json().code, 'SERVICE_UNAVAILABLE')
    assert.equal(response.headers['cache-control'], 'private, no-store')
    assert.ok(!response.body.includes(identityToken))
    assert.ok(!response.body.includes('private-cookie'))
  }

  assert.equal(query.mock.callCount(), 0)
})
