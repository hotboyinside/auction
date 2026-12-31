import type { Pool } from 'pg'
import type { AuctionSnapshot } from '@auction/api-client'
import {
  lotStatuses,
  lotOutcomeStatuses,
} from '@auction/api-client/lot-statuses'
import { lotStateSql, type LotStateRow } from './lot-state.js'

export type SnapshotRow = {
  id: string
  version: number
  status: AuctionSnapshot['status']
  serverNow: Date
  active: LotStateRow | null
  settled: LotStateRow | null
}

export async function findPublishedSnapshot(pool: Pool, id: string) {
  // Одна команда видит одну согласованную версию события и обоих лотов.
  const { rows } = await pool.query<SnapshotRow>(
    `SELECT a.id, a.public_version AS version, a.status, clock_timestamp() AS "serverNow",
            (SELECT ${lotStateSql} FROM auctions.lots l
             LEFT JOIN auctions.lot_withdrawals w ON w.lot_id = l.id
             WHERE l.auction_id = a.id AND l.status = ANY($2::text[])) AS active,
            (SELECT ${lotStateSql} FROM auctions.lots l
             LEFT JOIN auctions.lot_withdrawals w ON w.lot_id = l.id
             WHERE l.auction_id = a.id AND l.status = ANY($3::text[])
             ORDER BY COALESCE(w.recorded_at, l.finalized_at) DESC NULLS LAST, l.position DESC LIMIT 1) AS settled
     FROM auctions.auction_events a WHERE a.id = $1 AND a.publication_id IS NOT NULL`,
    [id, [lotStatuses.open, lotStatuses.suspended], lotOutcomeStatuses],
  )

  return rows[0]
}
