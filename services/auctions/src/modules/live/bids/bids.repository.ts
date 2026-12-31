import type { Pool, PoolClient } from 'pg'
import type { BidIntent, BidParams, BidRejectionCode } from './bids.schemas.js'
import { lotStateSql, type LotStateRow } from '../snapshot/lot-state.js'

export type BidSubmission = BidParams & BidIntent & { buyerId: string }

type DecisionRow = BidSubmission & {
  lotVersion: number
  decidedAt: Date
  rejectionCode: BidRejectionCode | null
}

type BidRow = DecisionRow & { state: LotStateRow; serverNow: Date }

export function createBidsRepository(pool: Pool) {
  return {
    async lockRequest(client: PoolClient, id: string) {
      // UUID общий для всех лотов. Два первых PUT с одним UUID не могут пройти одновременно.
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('bid-request:' || $1::uuid::text, 0))",
        [id],
      )
    },

    async find(id: string, client?: PoolClient) {
      const { rows } = await (client ?? pool).query<BidRow>(
        `SELECT b.id AS "bidRequestId", b.lot_id AS "lotId", b.buyer_id AS "buyerId",
                b.delivery_quote_id AS "deliveryQuoteId", to_jsonb(b.amount_minor) AS "amountMinor",
                b.decided_at AS "decidedAt", b.lot_version AS "lotVersion", b.rejection_code AS "rejectionCode",
                ${lotStateSql} AS state, clock_timestamp() AS "serverNow"
         FROM auctions.bid_requests b
         JOIN auctions.lots l ON l.id = b.lot_id
         LEFT JOIN auctions.lot_withdrawals w ON w.lot_id = l.id
         WHERE b.id = $1`,
        [id],
      )

      return rows[0]
    },

    async eligibility(client: PoolClient, { lotId, buyerId }: BidSubmission) {
      const { rows } = await client.query<{
        state: LotStateRow
        checkedAt: Date
        isBlocked: boolean
        isSeller: boolean
        extensionWindowSeconds: number
      }>(
        `SELECT ${lotStateSql} AS state, clock_timestamp() AS "checkedAt",
                s.account_id = $2 AS "isSeller",
                EXISTS (
                  SELECT 1 FROM auctions.lot_bidder_restrictions r
                  WHERE r.lot_id = l.id AND r.buyer_id = $2
                ) AS "isBlocked",
                a.details -> 'rules' -> 'extensionWindowSeconds' AS "extensionWindowSeconds"
         FROM auctions.lots l
         JOIN auctions.auction_events a ON a.id = l.auction_id
         JOIN auctions.seller_profiles s ON s.id = l.seller_id
         LEFT JOIN auctions.lot_withdrawals w ON w.lot_id = l.id
         WHERE l.id = $1 AND a.publication_id IS NOT NULL`,
        [lotId, buyerId],
      )

      return rows[0]
    },

    async accept(
      client: PoolClient,
      { lotId, buyerId, amountMinor }: BidSubmission,
      endsAt: Date,
    ) {
      const { rows } = await client.query<{ version: number }>(
        `WITH accepted AS (
          UPDATE auctions.lots SET current_price_minor = $2, leader_id = $3, ends_at = $4, version = version + 1
          WHERE id = $1 RETURNING auction_id, version
         )
         UPDATE auctions.auction_events a SET public_version = a.public_version + 1
         FROM accepted WHERE a.id = accepted.auction_id RETURNING accepted.version`,
        [lotId, amountMinor, buyerId, endsAt],
      )

      if (!rows[0]) {
        throw new Error('Failed to advance the auction version')
      }

      return rows[0].version
    },

    async save(client: PoolClient, decision: DecisionRow) {
      await client.query(
        `INSERT INTO auctions.bid_requests
          (id, lot_id, buyer_id, delivery_quote_id, amount_minor, decided_at, lot_version, rejection_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          decision.bidRequestId,
          decision.lotId,
          decision.buyerId,
          decision.deliveryQuoteId,
          decision.amountMinor,
          decision.decidedAt,
          decision.lotVersion,
          decision.rejectionCode,
        ],
      )
    },
  }
}

export type { BidRow }
