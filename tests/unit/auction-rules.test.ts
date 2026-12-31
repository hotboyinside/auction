import assert from 'node:assert/strict'
import test from 'node:test'
import { decideBid } from '../../services/auctions/src/modules/live/bids/bids.rules.js'
import {
  toLotState,
  type LotStateRow,
} from '../../services/auctions/src/modules/live/snapshot/lot-state.js'

const lot: LotStateRow = {
  lotId: '50000000-0000-4000-8000-000000000002',
  lotVersion: 2,
  status: 'open',
  startPriceMinor: 300_000,
  bidStepMinor: 10_000,
  currentPriceMinor: null,
  endsAt: '2026-12-10T16:01:30.000Z',
  hardEndsAt: '2026-12-10T16:05:00.000Z',
  finalizedAt: null,
  publicReasonCode: null,
}

const bid = {
  current: toLotState(lot),
  auctionStatus: 'live',
  isSeller: false,
  isBlocked: false,
  deliveryPriceMinor: 0,
  amountMinor: lot.startPriceMinor,
  bidStepMinor: lot.bidStepMinor,
  extensionWindowSeconds: 15,
  decidedAt: new Date('2026-12-10T16:00:00.000Z'),
} as const

test('only the exact start price or the next step can be accepted', () => {
  const next = toLotState({ ...lot, currentPriceMinor: lot.startPriceMinor })
  assert.equal(bid.current.nextBidMinor, 300_000)
  assert.equal(next.nextBidMinor, 310_000)
  assert.deepEqual(decideBid({ ...bid, amountMinor: 310_000 }), {
    reason: 'PRICE_CHANGED',
  })
  assert.deepEqual(decideBid({ ...bid, current: next }), {
    reason: 'PRICE_CHANGED',
  })
  assert.deepEqual(decideBid({ ...bid, current: next, amountMinor: 310_000 }), {
    endsAt: new Date('2026-12-10T16:01:30.000Z'),
  })
})

test('the decision instant controls the inclusive extension window and hard cap', () => {
  for (const [seconds, expected] of [
    ['14.999', '30.000'],
    ['15.000', '30.000'],
    ['15.001', '30.001'],
    ['29.999', '44.999'],
  ]) {
    const decidedAt = new Date(`2026-12-10T16:01:${seconds}Z`)
    assert.deepEqual(decideBid({ ...bid, decidedAt }), {
      endsAt: new Date(`2026-12-10T16:01:${expected}Z`),
    })
  }

  for (const hardEndsAt of [
    '2026-12-10T16:01:30.000Z',
    '2026-12-10T16:01:31.000Z',
  ]) {
    assert.deepEqual(
      decideBid({
        ...bid,
        current: { ...bid.current, hardEndsAt },
        decidedAt: new Date('2026-12-10T16:01:29.999Z'),
      }),
      { endsAt: new Date(hardEndsAt) },
    )
  }
})

test('deadline is exclusive and takes priority over an expired quote and changed price', () => {
  for (const time of ['2026-12-10T16:01:30.000Z', '2026-12-10T16:01:30.001Z']) {
    assert.deepEqual(
      decideBid({
        ...bid,
        decidedAt: new Date(time),
        deliveryPriceMinor: undefined,
        amountMinor: 1,
      }),
      { reason: 'BID_DEADLINE_PASSED' },
    )
  }
})

test('the next bid and the total with delivery must each fit the exact API range', () => {
  const amountMinor = Number.MAX_SAFE_INTEGER - 10
  const limitBid = {
    ...bid,
    current: { ...bid.current, nextBidMinor: amountMinor },
    amountMinor,
    bidStepMinor: 10,
    deliveryPriceMinor: 10,
  }

  assert.deepEqual(decideBid(limitBid), {
    endsAt: new Date('2026-12-10T16:01:30.000Z'),
  })

  for (const extra of [{ bidStepMinor: 11 }, { deliveryPriceMinor: 11 }]) {
    assert.throws(() => decideBid({ ...limitBid, ...extra }), {
      code: 'VALIDATION_FAILED',
    })
  }

  assert.throws(() => toLotState({ ...lot, currentPriceMinor: amountMinor }), {
    code: 'SERVICE_UNAVAILABLE',
  })
})

test('ineligible requests cannot bypass paused auctions, seller or buyer restrictions', () => {
  const invalid = {
    ...bid,
    isBlocked: true,
    isSeller: true,
    deliveryPriceMinor: undefined,
    amountMinor: 1,
  }

  assert.deepEqual(decideBid({ ...invalid, auctionStatus: 'paused' }), {
    reason: 'AUCTION_PAUSED',
  })
  assert.deepEqual(
    decideBid({
      ...invalid,
      current: toLotState({ ...lot, status: 'scheduled' }),
    }),
    { reason: 'LOT_NOT_OPEN' },
  )
  assert.deepEqual(decideBid(invalid), { reason: 'SELLER_CANNOT_BID' })
  assert.deepEqual(decideBid({ ...invalid, isSeller: false }), {
    reason: 'BIDDER_BLOCKED',
  })
  assert.deepEqual(
    decideBid({ ...invalid, isSeller: false, isBlocked: false }),
    { reason: 'PRICE_CHANGED' },
  )
  assert.deepEqual(decideBid({ ...bid, deliveryPriceMinor: undefined }), {
    reason: 'DELIVERY_QUOTE_INVALID',
  })
})
