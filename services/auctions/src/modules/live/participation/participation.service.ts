import {
  activeAuctionStatuses,
  auctionStatuses,
} from '@auction/api-client/auction-statuses'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { lotStatuses } from '@auction/api-client/lot-statuses'
import { areBidAmountsValid } from '@auction/api-client/validation'
import { HttpProblem } from '@auction/http'
import { checkBidBeforeDelivery } from '../bids/bids.rules.js'
import { toLotState } from '../snapshot/lot-state.js'
import type { createOrderLookup } from './order-lookup.js'
import type {
  createParticipationRepository,
  ParticipationRow,
} from './participation.repository.js'
import type { Participation } from './participation.schemas.js'

function personalStatus(row: ParticipationRow): Participation['myStatus'] {
  const { status } = row.state

  if (status === lotStatuses.unsold || status === lotStatuses.cancelled) {
    return status
  }

  if (status === lotStatuses.sold && row.wonOutcomeId) {
    return 'won'
  }

  if (!row.hasAcceptedBid) {
    return 'not_participating'
  }

  if (status === lotStatuses.sold) {
    return 'lost'
  }

  return row.isLeader ? 'leading' : 'outbid'
}

function biddingActions(
  row: ParticipationRow,
  live: Participation['live'],
): Participation['actions'] {
  if (row.isBlocked || row.isSeller) {
    return []
  }

  if (
    live.status === lotStatuses.scheduled &&
    activeAuctionStatuses.some((status) => status === row.auctionStatus)
  ) {
    return ['choose_delivery']
  }

  if (
    live.nextBidMinor === null ||
    row.auctionStatus !== auctionStatuses.live
  ) {
    return []
  }

  const access = checkBidBeforeDelivery({
    current: live,
    amountMinor: live.nextBidMinor,
    auctionStatus: row.auctionStatus,
    decidedAt: row.serverNow,
    isSeller: row.isSeller,
    isBlocked: row.isBlocked,
  })

  if ('reason' in access) {
    return []
  }

  const deliveryPriceMinor =
    row.lockedDelivery?.priceMinor ?? row.minQuotePriceMinor

  const canBid =
    deliveryPriceMinor !== null &&
    areBidAmountsValid({
      amountMinor: live.nextBidMinor,
      bidStepMinor: row.state.bidStepMinor,
      deliveryPriceMinor,
    })

  if (row.lockedDelivery) {
    return canBid ? ['bid'] : []
  }

  return canBid ? ['choose_delivery', 'bid'] : ['choose_delivery']
}

export function createParticipationService(
  repository: ReturnType<typeof createParticipationRepository>,
  lookup: ReturnType<typeof createOrderLookup>,
) {
  return {
    async get(lotId: string, buyerId: string): Promise<Participation> {
      const row = await repository.find(lotId, buyerId)

      if (!row) {
        throw new HttpProblem(404, apiErrorCodes.notFound, 'Lot not found')
      }

      const live = toLotState(row.state)
      const myStatus = personalStatus(row)
      const personal = {
        lotId: live.lotId,
        live,
        serverNow: row.serverNow.toISOString(),
        myStatus,
        latestBidRequestId: row.latestBidRequestId,
        lockedDelivery: row.lockedDelivery,
      }

      if (myStatus === 'won' && row.wonOutcomeId && row.payBy) {
        const payBy = row.payBy.toISOString()
        const order = await lookup(row.wonOutcomeId, buyerId, payBy)

        return {
          ...personal,
          ...order,
          payBy,
          actions: order.orderId
            ? ['open_order', 'contact_support']
            : ['contact_support'],
        }
      }

      return {
        ...personal,
        orderAvailability: 'none',
        orderId: null,
        payBy: null,
        actions:
          myStatus === 'lost' ? ['contact_support'] : biddingActions(row, live),
      }
    },
  }
}
