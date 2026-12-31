import {
  withdrawalReasonCodes,
  withdrawalReasons,
} from '../../constants/auction-reasons.js'
import { toLotState } from '../live/snapshot/lot-state.js'
import type { AuctionSnapshot } from '@auction/api-client'
import { auctionStatuses } from '@auction/api-client/auction-statuses'
import { lotStatuses } from '@auction/api-client/lot-statuses'
import type { SnapshotRepository } from './snapshot.repository.js'

const lotId = '50000000-0000-4000-8000-000000000002'

export async function readSnapshot(
  repository: SnapshotRepository,
  id: string,
): Promise<AuctionSnapshot | undefined> {
  const row = await repository.findById(id)

  if (!row) {
    return undefined
  }

  if ('status' in row) {
    return {
      auctionId: row.id,
      auctionVersion: row.version,
      serverNow: row.serverNow.toISOString(),
      status: row.status,
      activeLot: row.active ? toLotState(row.active) : null,
      lastSettledLot: row.settled ? toLotState(row.settled) : null,
      ...(row.status === auctionStatuses.cancelled
        ? {
            publicReasonCode: withdrawalReasonCodes.auction,
            publicReason: withdrawalReasons[withdrawalReasonCodes.auction],
          }
        : { publicReason: null }),
    }
  }

  return {
    auctionId: row.id,
    auctionVersion: row.version,
    serverNow: row.server_now.toISOString(),
    status: auctionStatuses.live,
    activeLot: {
      lotId,
      lotVersion: row.version,
      status: lotStatuses.open,
      currentPriceMinor: row.current_price_minor,
      nextBidMinor: row.next_bid_minor,
      endsAt: row.ends_at.toISOString(),
      hardEndsAt: row.hard_ends_at.toISOString(),
      outcome: null,
    },
    lastSettledLot: null,
    publicReason: null,
  }
}
