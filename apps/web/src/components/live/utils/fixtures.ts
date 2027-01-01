import {
  active,
  auction,
  consoleLot,
  lot,
  sold,
} from '../../catalog/utils/fixtures'
import { nextBidMinor, now, quote } from '../../participation/utils/fixtures'
import type { BidDecision, BidRequest, Participation } from './types'

export const metrics = {
  live: active,
  nowMs: now,
  timeZone: auction.timeZone,
  startPriceMinor: lot.startPriceMinor,
  extensionWindowSeconds: auction.rules.extensionWindowSeconds,
  isStale: false,
}

export const deadline = Date.parse('2026-12-27T16:04:30Z')

export const pending = {
  lotId: consoleLot.id,
  bidRequestId: '61172849-9547-4617-9289-2e24aba08888',
  intent: { amountMinor: nextBidMinor, deliveryQuoteId: quote.id },
} satisfies BidRequest

export function decided(decision: BidDecision) {
  return {
    status: 'decided',
    decision,
    deliveryQuoteId: pending.intent.deliveryQuoteId,
  } as const
}

export const accepted = {
  id: pending.bidRequestId,
  lotId: pending.lotId,
  amountMinor: pending.intent.amountMinor,
  outcome: 'accepted',
  decidedAt: '2026-12-27T16:03:01.000Z',
  lotVersion: active.lotVersion + 1,
} satisfies BidDecision

export const rejected = {
  ...accepted,
  outcome: 'rejected',
  reason: 'PRICE_CHANGED',
} satisfies BidDecision

const sameVersionRejection = { ...rejected, lotVersion: active.lotVersion }

export const invalidDelivery = decided({
  ...sameVersionRejection,
  reason: 'DELIVERY_QUOTE_INVALID',
})

export const blocked = decided({
  ...sameVersionRejection,
  reason: 'BIDDER_BLOCKED',
})

export const deadlineRejection = {
  ...sameVersionRejection,
  reason: 'BID_DEADLINE_PASSED',
  decidedAt: new Date(deadline).toISOString(),
} satisfies BidDecision

export const raised = {
  ...active,
  currentPriceMinor: accepted.amountMinor,
  nextBidMinor: accepted.amountMinor + lot.bidStepMinor,
  lotVersion: accepted.lotVersion,
}

export const soldAfterRaise = {
  ...sold,
  lotVersion: raised.lotVersion + 1,
  currentPriceMinor: raised.currentPriceMinor,
  outcome: {
    status: 'sold' as const,
    finalizedAt: new Date(deadline).toISOString(),
    finalPriceMinor: raised.currentPriceMinor,
    publicReason: null,
  },
}

// Другой участник сделал ставку в 16:04:25, за пять секунд до дедлайна.
export const extended = {
  ...raised,
  endsAt: '2026-12-27T16:04:45.000Z',
}

export const locked = { ...quote, status: 'locked', expiresAt: null } as const

export const participant = {
  myStatus: 'not_participating',
  actions: ['bid'],
  lockedDelivery: null,
  latestBidRequestId: null,
  orderAvailability: 'none',
  orderId: null,
  payBy: null,
  live: active,
  lotId: lot.id,
  serverNow: new Date(now).toISOString(),
} satisfies Participation

export const leading = {
  ...participant,
  myStatus: 'leading',
  lockedDelivery: locked,
  latestBidRequestId: accepted.id,
  live: raised,
  serverNow: accepted.decidedAt,
} satisfies Participation

export const bidProps = {
  lot: { ...consoleLot, bidStepMinor: lot.bidStepMinor },
  live: active,
  participation: participant,
  quote,
  bid: { status: 'ready' } as const,
  nowMs: now,
  isStale: false,
}
