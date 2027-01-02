import type { AuctionStatus } from '@auction/api-client/auction-statuses'
import type { Pool } from 'pg'
import type { DeliveryQuote } from '../../delivery/delivery.schemas.js'
import { lotStateSql, type LotStateRow } from '../snapshot/lot-state.js'

export type ParticipationRow = {
  state: LotStateRow
  serverNow: Date
  auctionStatus: AuctionStatus
  isSeller: boolean
  isBlocked: boolean
  isLeader: boolean
  hasAcceptedBid: boolean
  minQuotePriceMinor: number | null
  latestBidRequestId: string | null
  lockedDelivery: DeliveryQuote | null
  wonOutcomeId: string | null
  payBy: Date | null
}

export function createParticipationRepository(pool: Pool) {
  return {
    async find(lotId: string, buyerId: string) {
      // Один снимок PostgreSQL для версии лота, допуска, решений и доставки.
      // Идентификатор итога и срок оплаты выбираем только для победителя.
      const { rows } = await pool.query<ParticipationRow>(
        `SELECT ${lotStateSql} AS state, statement_timestamp() AS "serverNow",
                a.status AS "auctionStatus", s.account_id = $2 AS "isSeller",
                l.leader_id IS NOT DISTINCT FROM $2 AS "isLeader",
                EXISTS (
                  SELECT FROM auctions.lot_bidder_restrictions r
                  WHERE r.lot_id = l.id AND r.buyer_id = $2
                ) AS "isBlocked",
                EXISTS (
                  SELECT FROM auctions.bid_requests b
                  WHERE b.lot_id = l.id AND b.buyer_id = $2 AND b.rejection_code IS NULL
                ) AS "hasAcceptedBid",
                (SELECT b.id FROM auctions.bid_requests b
                 WHERE b.lot_id = l.id AND b.buyer_id = $2
                 ORDER BY b.decision_number DESC LIMIT 1) AS "latestBidRequestId",
                (SELECT to_jsonb(min(q.price_minor)) FROM auctions.delivery_quotes q
                  JOIN auctions.pickup_points p ON p.id = q.pickup_point_id AND p.is_active
                  JOIN auctions.shipping_cities c ON c.id = p.city_id
                  WHERE q.lot_id = l.id AND q.buyer_id = $2 AND q.locked_at IS NULL
                    AND q.created_at <= statement_timestamp() AND statement_timestamp() < q.expires_at
                    AND q.city_id = c.id AND q.city = c.name AND q.address = p.address
                    AND l.details -> 'destinations' @> jsonb_build_array(jsonb_build_object(
                      'destinationCityId', q.city_id, 'priceMinor', q.price_minor, 'estimatedDays', q.estimated_days
                    ))
                ) AS "minQuotePriceMinor",
                CASE WHEN d.id IS NOT NULL THEN jsonb_build_object(
                  'id', d.id, 'lotId', d.lot_id, 'status', 'locked', 'expiresAt', NULL,
                  'pickupPoint', jsonb_build_object(
                    'id', d.pickup_point_id, 'cityId', d.city_id, 'city', d.city, 'address', d.address
                  ),
                  'priceMinor', d.price_minor, 'estimatedDays', d.estimated_days
                ) ELSE NULL END AS "lockedDelivery",
                o.id AS "wonOutcomeId", o.finalized_at + interval '72 hours' AS "payBy"
         FROM auctions.lots l
         JOIN auctions.auction_events a ON a.id = l.auction_id
         JOIN auctions.seller_profiles s ON s.id = l.seller_id
         LEFT JOIN auctions.lot_withdrawals w ON w.lot_id = l.id
         LEFT JOIN auctions.delivery_quotes d
           ON d.lot_id = l.id AND d.buyer_id = $2 AND d.locked_at IS NOT NULL
         LEFT JOIN auctions.lot_outcomes o ON o.lot_id = l.id AND o.winner_id = $2 AND o.status = 'sold'
         WHERE l.id = $1 AND a.publication_id IS NOT NULL`,
        [lotId, buyerId],
      )

      return rows[0]
    },
  }
}
