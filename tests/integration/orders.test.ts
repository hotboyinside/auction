import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import type { components } from '../../packages/api-client/src/types.js'
import { createBuyerSession, type TestSession } from '../auth-fixture.js'
import { bidder, bidPath, bidResponse, submitBid } from '../bid-fixture.js'
import { approve, publish, read } from '../catalog-fixture.js'
import { runFixtureSql } from '../fixture.js'
import { get, problem, write } from '../listing-fixture.js'
import { endNow, startNow, waitForAuction } from '../settlement-fixture.js'
import { isStorageEnabled } from '../storage-fixture.js'

type Schemas = components['schemas']
const purchases = '/api/v1/me/orders?perspective=buyer'
const sales = '/api/v1/me/orders?perspective=seller'

async function waitForOrder(buyer: TestSession, lotId: string) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const { data } = await read<Schemas['OrderViewPage']>(purchases, buyer)
    const result = data.find(({ order }) => order.lotId === lotId)

    if (result?.view === 'buyer') {
      return result
    }

    await delay(100)
  }

  assert.fail('Timed out waiting for order for lot ' + lotId)
}

// Повторяем публикацию до закрытия второго лота. Следующая победа пройдёт
// через ту же очередь и подтвердит, что обработка дубликата не остановила её.
async function replayVictory(lotId: string) {
  const state = (sql: string) =>
    runFixtureSql(
      sql +
        " WHERE id = (SELECT id FROM auctions.lot_outcomes WHERE lot_id = :'id');",
      'id',
      lotId,
    )

  const published =
    'SELECT published_at IS NOT NULL FROM auctions.message_outbox'

  let hasReplayed = false

  for (let attempt = 0; attempt < 30; attempt++) {
    if (state(published) === 't') {
      if (hasReplayed) {
        return
      }

      state(
        'UPDATE auctions.message_outbox SET published_at = NULL, available_at = clock_timestamp()',
      )
      hasReplayed = true
    }

    await delay(100)
  }

  assert.fail('Outbox replay did not finish')
}

function checkLookup(
  outcomeId: string,
  buyerId: string,
  order: Schemas['Order'],
) {
  execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'deals',
      'node',
      'tests/integration/fixtures/order-lookup.mjs',
      outcomeId,
      buyerId,
      order.id,
      order.payBy,
    ],
    { timeout: 10000 },
  )
}

test(
  'settled lots create private orders once, with locked prices, delivery and versioned contacts',
  { skip: !isStorageEnabled, timeout: 90000 },
  async () => {
    const first = await approve()
    const { editor, seller } = first
    const second = await approve(first)
    const { path, auctionId } = await publish(editor, [
      first.selected,
      second.selected,
    ])

    const { data: lots } = await read<Schemas['LotSummaryPage']>(path + '/lots')
    const buyer = createBuyerSession()
    const stranger = createBuyerSession()
    await problem(await get(purchases), 401, 'SESSION_REQUIRED')
    await problem(await get(sales, buyer), 403, 'FORBIDDEN')
    assert.deepEqual(
      (await read<Schemas['OrderViewPage']>(purchases, buyer)).data,
      [],
    )
    startNow(auctionId)

    for (const lot of lots) {
      await waitForAuction(path, 'live', lot.id)
      const lotPath = '/api/v1/lots/' + lot.id
      const { quote } = await bidder(lotPath, undefined, buyer)
      const { decision } = await bidResponse(
        await submitBid(bidPath(lotPath), buyer, {
          amountMinor: lot.startPriceMinor,
          deliveryQuoteId: quote.id,
        }),
      )

      assert.equal(decision.outcome, 'accepted')
      endNow(lot.id)
      const view = await waitForOrder(buyer, lot.id)
      const { order } = view
      assert.equal(order.auctionId, auctionId)
      assert.equal(order.status, 'awaiting_payment')
      assert.equal(order.paymentStatus, 'unpaid')
      assert.equal(order.lotPriceMinor, lot.startPriceMinor)
      assert.equal(order.deliveryMinor, quote.priceMinor)
      assert.equal(order.totalMinor, lot.startPriceMinor + quote.priceMinor)
      assert.deepEqual(view.deliveryPoint, quote.pickupPoint)
      assert.equal(view.fulfillmentContact, null)
      const closed = await read<Schemas['Lot']>(lotPath)
      assert.equal(order.finalizedAt, closed.live.outcome?.finalizedAt)
      assert.equal(
        Date.parse(order.payBy) - Date.parse(order.finalizedAt),
        72 * 60 * 60 * 1000,
      )

      if (lot === lots[0]) {
        await replayVictory(lot.id)
      }
    }

    const page = await read<Schemas['OrderViewPage']>(
      purchases + '&limit=1',
      buyer,
    )

    const view = page.data[0]
    assert.ok(view && page.pagination.nextCursor)
    const cursor = '&cursor=' + encodeURIComponent(page.pagination.nextCursor)
    const last = await read<Schemas['OrderViewPage']>(purchases + cursor, buyer)
    assert.equal(last.data.length, 1)
    assert.notEqual(last.data[0]?.order.id, view.order.id)
    assert.equal(last.pagination.nextCursor, null)
    await problem(
      await get(purchases + cursor, stranger),
      400,
      'INVALID_REQUEST',
    )

    const { order } = view
    const resource = '/api/v1/orders/' + order.id
    const endpoint = resource + '/fulfillment-contact'
    const original = await get(resource, buyer)
    const etag = original.headers.get('etag')
    assert.ok(etag)
    assert.deepEqual(await original.json(), view)
    await problem(await get(resource, stranger), 404, 'NOT_FOUND')
    await problem(
      await get(resource + '?perspective=editor', buyer),
      403,
      'FORBIDDEN',
    )
    const body = {
      recipientName: '  Анна  ',
      recipientPhone: '+7 000 000-00-00',
    }

    await problem(
      await write(endpoint, 'PUT', stranger, body, etag),
      404,
      'NOT_FOUND',
    )
    await problem(
      await write(
        endpoint,
        'PUT',
        { ...buyer, csrfToken: randomUUID() },
        body,
        etag,
      ),
      403,
      'FORBIDDEN',
    )
    await problem(
      await write(endpoint, 'PUT', buyer, body),
      428,
      'PRECONDITION_REQUIRED',
    )
    await problem(
      await write(endpoint, 'PUT', buyer, { recipientName: '  ' }, etag),
      422,
      'VALIDATION_FAILED',
    )
    await problem(
      await write(endpoint, 'PUT', buyer, { ...body, deliveryMinor: 0 }, etag),
      400,
      'INVALID_REQUEST',
    )

    const key = randomUUID()
    const save = () => write(endpoint, 'PUT', buyer, body, etag, key)
    const [one, two] = await Promise.all([save(), save()])
    assert.equal(one.status, 200)
    assert.equal(two.status, 200)
    const saved: Schemas['BuyerOrder'] = await one.json()
    assert.equal(saved.order.version, order.version + 1)
    assert.deepEqual(saved.fulfillmentContact, {
      ...body,
      recipientName: 'Анна',
    })
    assert.deepEqual(await two.json(), saved)
    const next = one.headers.get('etag')
    assert.ok(next && next !== etag)
    const change = { recipientName: 'Иван' }
    const reused = await write(endpoint, 'PUT', buyer, change, next, key)
    await problem(reused, 409, 'IDEMPOTENCY_KEY_REUSED')
    assert.equal(reused.headers.get('etag'), null)
    const stale = await write(endpoint, 'PUT', buyer, change, etag)
    await problem(stale, 412, 'RESOURCE_VERSION_CONFLICT')
    assert.equal(stale.headers.get('etag'), next)
    const changed = await write(endpoint, 'PUT', buyer, change, next)
    assert.equal(changed.status, 200)
    const latest: Schemas['BuyerOrder'] = await changed.json()
    assert.deepEqual(latest.fulfillmentContact, {
      ...change,
      recipientPhone: null,
    })
    assert.deepEqual(await (await save()).json(), latest)

    const sellerView = await read<Schemas['SellerOrder']>(resource, seller)
    assert.equal(sellerView.view, 'seller')
    assert.equal(sellerView.dispatch, null)
    assert.equal('fulfillmentContact' in sellerView, false)
    const sellerList = await read<Schemas['OrderViewPage']>(sales, seller)
    assert.equal(sellerList.data.length, 2)
    assert.ok(
      sellerList.data.every(
        (item) => item.view === 'seller' && !('deliveryPoint' in item),
      ),
    )
    const profilePath = '/api/v1/me/seller-profile'
    const profile = await get(profilePath, seller)
    const profileTag = profile.headers.get('etag')
    assert.ok(profileTag)
    const { shippingCityId, phone } = await profile.json()
    const updated = await write(
      profilePath,
      'PUT',
      seller,
      {
        displayName: 'Новое имя',
        phone,
        shippingCityId,
        acceptsDispatchTerms: true,
      },
      profileTag,
    )

    assert.equal(updated.status, 200)
    assert.equal((await updated.json()).status, 'pending_review')
    await problem(
      await write('/api/v1/me/listings', 'POST', seller, first.useDefault),
      403,
      'FORBIDDEN',
    )
    assert.deepEqual(await read(sales, seller), sellerList)
    assert.deepEqual(await read(resource, seller), sellerView)
    assert.deepEqual(
      await read(resource + '?perspective=seller', seller),
      sellerView,
    )
    await problem(
      await get(resource + '?perspective=seller', stranger),
      404,
      'NOT_FOUND',
    )
    await problem(
      await write(endpoint, 'PUT', seller, body, etag),
      404,
      'NOT_FOUND',
    )
    const firstSale = await read<Schemas['OrderViewPage']>(
      sales + '&limit=1',
      seller,
    )

    const nextSale = firstSale.pagination.nextCursor
    assert.ok(nextSale)
    const secondSale = await read<Schemas['OrderViewPage']>(
      sales + '&cursor=' + encodeURIComponent(nextSale),
      seller,
    )

    assert.deepEqual([...firstSale.data, ...secondSale.data], sellerList.data)

    const editorView = await read<Schemas['EditorOrder']>(
      resource + '?perspective=editor',
      editor,
    )

    assert.equal(editorView.view, 'editor')
    assert.equal(editorView.buyerId, buyer.userId)
    assert.equal('fulfillmentContact' in editorView, false)

    const outcomeId = runFixtureSql(
      "SELECT id FROM auctions.lot_outcomes WHERE lot_id = :'id';",
      'id',
      order.lotId,
    )

    checkLookup(outcomeId, buyer.userId, order)
    assert.equal(
      (
        await write('/internal/orders/lookup', 'POST', buyer, {
          outcomeId,
          buyerId: buyer.userId,
        })
      ).status,
      404,
    )
  },
)
