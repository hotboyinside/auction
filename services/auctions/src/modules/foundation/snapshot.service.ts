import type { AuctionSnapshot } from '@auction/api-client'
import type { SnapshotDatabase } from './snapshot.repository.js'
import { findSnapshotRow } from './snapshot.repository.js'

const lotId = '50000000-0000-4000-8000-000000000002'

export async function readSnapshot(
  pool: SnapshotDatabase,
  id: string,
): Promise<AuctionSnapshot | undefined> {
  const row = await findSnapshotRow(pool, id)

  if (!row) {
    return undefined
  }

  return {
    auctionId: row.id,
    auctionVersion: row.version,
    serverNow: row.server_now.toISOString(),
    status: 'live',
    activeLot: {
      lotId,
      lotVersion: row.version,
      status: 'open',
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
