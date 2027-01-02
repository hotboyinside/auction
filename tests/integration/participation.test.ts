import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import type { components } from '../../packages/api-client/src/types.js'
import { createBuyerSession, type TestSession } from '../auth-fixture.js'
import {
  bidder,
  bidPath,
  bidResponse,
  publishedLot,
  submitBid,
} from '../bid-fixture.js'
import { read } from '../catalog-fixture.js'
import { get, problem } from '../listing-fixture.js'
import { endNow, startNow, waitForAuction } from '../settlement-fixture.js'
import { isStorageEnabled } from '../storage-fixture.js'

type Schemas = components['schemas']
type Participation = Schemas['Participation']

function expectNoOrder(state: Participation) {
  assert.equal(state.orderAvailability, 'none')
  assert.equal(state.orderId, null)
  assert.equal(state.payBy, null)
  assert.ok(!state.actions.includes('open_order'))
}

test(
  'personal participation survives sign-in and only the winner can open the resulting order',
  { skip: !isStorageEnabled, timeout: 60_000 },
  async () => {
    const { auctionId, path, lotPath, lotId, startPrice, seller } =
      await publishedLot()

    const endpoint = lotPath + '/participation'
    const personal = async (session: TestSession): Promise<Participation> => {
      const response = await get(endpoint, session)
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('cache-control'), 'private, no-store')
      const state: Participation = await response.json()
      assert.equal(state.lotId, lotId)
      assert.equal(state.live.lotId, lotId)
      assert.ok(Number.isFinite(Date.parse(state.serverNow)))

      return state
    }

    const guest = await get(endpoint)
    assert.equal(guest.headers.get('cache-control'), 'private, no-store')
    await problem(guest, 401, 'SESSION_REQUIRED')
    const email = randomUUID() + '@example.test'
    const buyer = createBuyerSession(email)
    await problem(
      await get('/api/v1/lots/' + randomUUID() + '/participation', buyer),
      404,
      'NOT_FOUND',
    )
    await problem(
      await get(endpoint + '?buyerId=' + seller.userId, buyer),
      400,
      'INVALID_REQUEST',
    )
    const before = await personal(buyer)
    assert.equal(before.myStatus, 'not_participating')
    assert.ok(before.actions.includes('choose_delivery'))
    assert.ok(!before.actions.includes('bid'))
    assert.equal(before.latestBidRequestId, null)
    assert.equal(before.lockedDelivery, null)
    expectNoOrder(before)

    const first = await bidder(lotPath)
    const { quote } = await bidder(lotPath, undefined, buyer)
    startNow(auctionId)
    await waitForAuction(path, 'live', lotId)
    assert.ok(!(await personal(seller)).actions.includes('bid'))
    const active = await personal(buyer)
    assert.ok(active.actions.includes('bid'))
    assert.equal(active.lockedDelivery, null)
    const initial = await bidResponse(
      await submitBid(bidPath(lotPath), first.session, {
        amountMinor: startPrice,
        deliveryQuoteId: first.quote.id,
      }),
    )

    assert.equal(initial.decision.outcome, 'accepted')
    assert.equal((await personal(first.session)).myStatus, 'leading')
    const amountMinor = initial.current.nextBidMinor
    assert.ok(amountMinor !== null)
    const raise = { amountMinor, deliveryQuoteId: quote.id }
    const request = bidPath(lotPath)
    const accepted = await bidResponse(await submitBid(request, buyer, raise))
    assert.equal(accepted.decision.outcome, 'accepted')
    const outbid = await personal(first.session)
    assert.equal(outbid.myStatus, 'outbid')
    assert.equal(outbid.latestBidRequestId, initial.decision.id)
    assert.equal(outbid.lockedDelivery?.id, first.quote.id)
    assert.deepEqual(outbid.live, accepted.current)

    // Отказ не меняет лидерство. Повтор предыдущего PUT не создаёт новое решение.
    const rejected = await bidResponse(
      await submitBid(bidPath(lotPath), buyer, raise),
    )

    assert.equal(rejected.decision.outcome, 'rejected')
    await bidResponse(await submitBid(request, buyer, raise), 200)
    const restored = createBuyerSession(email)
    assert.equal(restored.userId, buyer.userId)
    assert.notEqual(restored.cookie, buyer.cookie)
    const leading = await personal(restored)
    assert.equal(leading.myStatus, 'leading')
    assert.equal(leading.latestBidRequestId, rejected.decision.id)
    assert.equal(leading.live.lotVersion, accepted.current.lotVersion)
    assert.deepEqual(leading.lockedDelivery, {
      ...quote,
      status: 'locked',
      expiresAt: null,
    })
    assert.ok(leading.actions.includes('bid'))
    assert.ok(!leading.actions.includes('choose_delivery'))
    expectNoOrder(leading)

    endNow(lotId)
    const final = await waitForAuction(path, 'completed')
    const lost = await personal(first.session)
    assert.equal(lost.myStatus, 'lost')
    assert.deepEqual(lost.live, final.lastSettledLot)
    assert.equal(lost.lockedDelivery?.id, first.quote.id)
    expectNoOrder(lost)
    const observer = await personal(seller)
    assert.equal(observer.myStatus, 'not_participating')
    assert.equal(observer.latestBidRequestId, null)
    assert.equal(observer.lockedDelivery, null)
    expectNoOrder(observer)

    const outcome = final.lastSettledLot?.outcome
    assert.ok(outcome && outcome.status === 'sold')
    const payBy = new Date(
      Date.parse(outcome.finalizedAt) + 72 * 60 * 60 * 1000,
    ).toISOString()

    for (let attempt = 0; attempt < 80; attempt++) {
      const won = await personal(restored)
      assert.equal(won.myStatus, 'won')
      assert.deepEqual(won.live, final.lastSettledLot)
      assert.equal(won.payBy, payBy)
      assert.equal(won.latestBidRequestId, rejected.decision.id)
      assert.equal(won.lockedDelivery?.id, quote.id)
      assert.ok(!won.actions.includes('bid'))

      if (won.orderAvailability === 'available') {
        assert.ok(won.orderId && won.actions.includes('open_order'))
        const order = await read<Schemas['BuyerOrder']>(
          '/api/v1/orders/' + won.orderId,
          restored,
        )

        assert.equal(order.order.lotId, lotId)
        assert.equal(order.order.payBy, payBy)
        assert.equal(order.order.lotPriceMinor, amountMinor)
        assert.deepEqual(order.deliveryPoint, quote.pickupPoint)

        return
      }

      assert.equal(won.orderAvailability, 'preparing')
      assert.equal(won.orderId, null)
      assert.ok(!won.actions.includes('open_order'))
      await delay(100)
    }

    assert.fail('Order did not become available to the winner')
  },
)
