import assert from 'node:assert/strict'
import test from 'node:test'
import type { AuctionSnapshot } from '../../packages/api-client/src/types.js'
import { isValidAuctionSnapshot } from '../../apps/web/src/api/auctionSnapshot.js'
import { auctionId } from '../fixture.js'

const snapshot = {
  auctionId,
  auctionVersion: 4,
  status: 'live',
  serverNow: '2026-12-10T12:13:14.000Z',
  activeLot: {
    lotId: '50000000-0000-4000-8000-000000000002',
    lotVersion: 5,
    status: 'open',
    currentPriceMinor: 9900,
    nextBidMinor: 10000,
    endsAt: '2026-12-10T12:15:00Z',
    hardEndsAt: '2026-12-10T12:20:00Z',
    outcome: null,
  },
  lastSettledLot: null,
  publicReason: null,
} satisfies AuctionSnapshot

test('snapshot rejects incomplete initial responses and malformed stream frames', () => {
  for (const value of [
    null,
    { auctionId, activeLot: { currentPriceMinor: 2500 } },
    { ...snapshot, auctionId: snapshot.activeLot.lotId },
    { ...snapshot, activeLot: { currentPriceMinor: 2500 } },
    { ...snapshot, status: 'draft' },
    { ...snapshot, serverNow: '2026-02-31T12:00:00Z' },
    { ...snapshot, resumeAt: '12:00' },
    { ...snapshot, auctionVersion: Number.MAX_SAFE_INTEGER + 1 },
    { ...snapshot, lastSettledLot: { ...snapshot.activeLot, outcome: {} } },
  ]) {
    assert.equal(isValidAuctionSnapshot(value, auctionId), false)
  }

  for (const field of Object.keys(snapshot)) {
    assert.equal(
      isValidAuctionSnapshot({ ...snapshot, [field]: undefined }, auctionId),
      false,
      field,
    )
  }

  for (const patch of [
    { lotId: 'invalid' },
    { lotVersion: 0 },
    { status: 'paused' },
    { currentPriceMinor: -1 },
    { nextBidMinor: 1.5 },
    { endsAt: 'invalid' },
    { hardEndsAt: undefined },
    { outcome: { status: 'sold' } },
  ]) {
    assert.equal(
      isValidAuctionSnapshot(
        { ...snapshot, activeLot: { ...snapshot.activeLot, ...patch } },
        auctionId,
      ),
      false,
    )
  }

  assert.equal(isValidAuctionSnapshot(snapshot, auctionId), true)
})

test('snapshot accepts nullable fields and validates a settled lot and its outcome', () => {
  const outcome = {
    status: 'cancelled',
    finalizedAt: snapshot.serverNow,
    finalPriceMinor: null,
    publicReasonCode: 'lot_withdrawn',
    publicReason: 'The editor withdrew this lot before bidding opened',
  } as const

  const lastSettledLot = {
    ...snapshot.activeLot,
    status: 'cancelled',
    currentPriceMinor: null,
    nextBidMinor: null,
    endsAt: null,
    hardEndsAt: null,
    outcome,
  } as const

  const completed = {
    ...snapshot,
    status: 'completed',
    resumeAt: null,
    activeLot: null,
    lastSettledLot,
  } satisfies AuctionSnapshot

  assert.ok(isValidAuctionSnapshot(completed, auctionId))

  for (const patch of [
    { status: 'open' },
    { finalPriceMinor: -1 },
    { finalizedAt: null },
    { publicReasonCode: 10 },
    { publicReason: undefined },
  ]) {
    assert.equal(
      isValidAuctionSnapshot(
        {
          ...completed,
          lastSettledLot: {
            ...lastSettledLot,
            outcome: { ...outcome, ...patch },
          },
        },
        auctionId,
      ),
      false,
    )
  }
})
