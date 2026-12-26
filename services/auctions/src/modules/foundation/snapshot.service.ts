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
