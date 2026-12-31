import {
  auctionStatuses,
  type AuctionStatus,
} from '@auction/api-client/auction-statuses'
import { lotStatuses } from '@auction/api-client/lot-statuses'
import { areBidAmountsValid } from '@auction/api-client/validation'
import { millisecondsPerSecond } from '../../../constants/timing.js'
import { validation } from '../../../utils/input.js'
import type { BidResponse, BidRejectionCode } from './bids.schemas.js'

type BidBeforeDelivery = {
  auctionStatus: AuctionStatus
  current: BidResponse['current']
  amountMinor: number
  isSeller: boolean
  isBlocked: boolean
  decidedAt: Date
}

type BidCheck = BidBeforeDelivery & {
  deliveryPriceMinor: number | undefined
  bidStepMinor: number
  extensionWindowSeconds: number
}

export function checkBidBeforeDelivery(
  input: BidBeforeDelivery,
):
  | { reason: BidRejectionCode }
  | { deadlineMs: number; hardDeadlineMs: number } {
  const { current, decidedAt } = input

  if (
    input.auctionStatus === auctionStatuses.paused ||
    current.status === lotStatuses.suspended
  ) {
    return { reason: 'AUCTION_PAUSED' }
  }

  if (
    input.auctionStatus !== auctionStatuses.live ||
    current.status !== lotStatuses.open ||
    !current.endsAt ||
    !current.hardEndsAt
  ) {
    return { reason: 'LOT_NOT_OPEN' }
  }

  const deadlineMs = Date.parse(current.endsAt)

  if (decidedAt.getTime() >= deadlineMs) {
    return { reason: 'BID_DEADLINE_PASSED' }
  }

  if (input.isSeller) {
    return { reason: 'SELLER_CANNOT_BID' }
  }

  if (input.isBlocked) {
    return { reason: 'BIDDER_BLOCKED' }
  }

  if (input.amountMinor !== current.nextBidMinor) {
    return { reason: 'PRICE_CHANGED' }
  }

  return { deadlineMs, hardDeadlineMs: Date.parse(current.hardEndsAt) }
}

export function decideBid(
  input: BidCheck,
): { reason: BidRejectionCode } | { endsAt: Date } {
  const { decidedAt, amountMinor, deliveryPriceMinor } = input
  const access = checkBidBeforeDelivery(input)

  if ('reason' in access) {
    return access
  }

  if (deliveryPriceMinor === undefined) {
    return { reason: 'DELIVERY_QUOTE_INVALID' }
  }

  if (
    !areBidAmountsValid({
      amountMinor,
      bidStepMinor: input.bidStepMinor,
      deliveryPriceMinor,
    })
  ) {
    validation('The next bid or total price exceeds the safe integer range')
  }

  const extensionMs = input.extensionWindowSeconds * millisecondsPerSecond
  const proposedMs = decidedAt.getTime() + extensionMs
  const endsAt = Math.min(
    access.hardDeadlineMs,
    Math.max(access.deadlineMs, proposedMs),
  )

  return { endsAt: new Date(endsAt) }
}
