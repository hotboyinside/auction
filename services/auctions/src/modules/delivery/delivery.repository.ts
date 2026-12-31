import type { Pool, PoolClient } from 'pg'
import { activeAuctionStatuses } from '@auction/api-client/auction-statuses'
import { lotOutcomeStatuses } from '@auction/api-client/lot-statuses'
import type {
  DeliveryOption,
  DeliveryQuote,
  ShippingCity,
} from './delivery.schemas.js'

export type QuoteRow = Omit<DeliveryQuote, 'expiresAt' | 'status'> & {
  createdAt: Date
  expiresAt: Date
  lockedAt: Date | null
}

type OptionFilter =
  | { cityId: string; afterId: string | undefined; limit: number }
  | { pickupPointId: string }

// Один запрос для витрины, выдачи и повторной проверки перед первой ставкой.
// LEFT JOIN отличает пустую страницу опубликованного лота от отсутствующего лота.
export async function findOptions(
  database: Pool | PoolClient,
  lotId: string,
  filter: OptionFilter,
) {
  const { rows } = await database.query<DeliveryOption | { point: null }>(
    `SELECT available.point, available."priceMinor", available."estimatedDays"
     FROM auctions.lots l
     JOIN auctions.auction_events a ON a.id = l.auction_id
     LEFT JOIN LATERAL (
       SELECT p.id, jsonb_build_object('id', p.id, 'cityId', c.id, 'city', c.name, 'address', p.address) AS point,
              route -> 'priceMinor' AS "priceMinor", route -> 'estimatedDays' AS "estimatedDays"
       FROM jsonb_array_elements(l.details -> 'destinations') route
       JOIN auctions.shipping_cities c ON c.id = (route ->> 'destinationCityId')::uuid
       JOIN auctions.pickup_points p ON p.city_id = c.id AND p.is_active
       WHERE a.status = ANY($2::text[]) AND l.status <> ALL($3::text[])
         AND ($4::uuid IS NULL OR p.city_id = $4)
         AND ($5::uuid IS NULL OR p.id > $5)
         AND ($6::uuid IS NULL OR p.id = $6)
       ORDER BY p.id LIMIT $7
     ) available ON true
     WHERE l.id = $1 AND a.publication_id IS NOT NULL
     ORDER BY available.id`,
    [
      lotId,
      activeAuctionStatuses,
      lotOutcomeStatuses,
      ...('cityId' in filter
        ? [filter.cityId, filter.afterId ?? null, null, filter.limit]
        : [null, null, filter.pickupPointId, 1]),
    ],
  )

  if (rows.length === 0) {
    return
  }

  return rows.filter((row) => row.point !== null)
}

// Сериализуем выдачу и первую фиксацию только для этой пары. В READ COMMITTED
// следующий SELECT видит результат конкурирующей транзакции после её коммита.
export async function lockSelection(
  client: PoolClient,
  buyerId: string,
  lotId: string,
) {
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtextextended(
       jsonb_build_array('delivery-selection'::text, $1::uuid, $2::uuid)::text, 0
     ))`,
    [buyerId, lotId],
  )
}

export async function findQuote(
  database: Pool | PoolClient,
  buyerId: string,
  lotId: string,
  id: string | null,
  purpose: 'read' | 'bid' = 'read',
) {
  const { rows } = await database.query<QuoteRow>(
    `SELECT id, lot_id AS "lotId", created_at AS "createdAt", expires_at AS "expiresAt",
            locked_at AS "lockedAt", to_jsonb(price_minor) AS "priceMinor", estimated_days AS "estimatedDays",
            jsonb_build_object('id', pickup_point_id, 'cityId', city_id, 'city', city, 'address', address) AS "pickupPoint"
       FROM auctions.delivery_quotes
      WHERE buyer_id = $1 AND lot_id = $2
        AND (($3::uuid IS NULL AND locked_at IS NOT NULL) OR id = $3)
        AND ($4::text = 'read' OR locked_at IS NOT NULL
             OR (created_at <= statement_timestamp() AND statement_timestamp() < expires_at))`,
    [buyerId, lotId, id, purpose],
  )

  return rows[0]
}

export async function lockBidPickupPoint(
  client: PoolClient,
  point: QuoteRow['pickupPoint'],
) {
  const { rows } = await client.query<{ isAvailable: boolean | null }>(
    'SELECT auctions.lock_bid_pickup_point($1, $2) AS "isAvailable"',
    [point.id, point.cityId],
  )

  return rows[0]?.isAvailable === true
}

export async function markLocked(
  client: PoolClient,
  id: string,
  decidedAt: Date,
) {
  const { rowCount } = await client.query(
    `UPDATE auctions.delivery_quotes SET locked_at = $2 WHERE id = $1 AND locked_at IS NULL`,
    [id, decidedAt],
  )

  return rowCount === 1
}

export function createDeliveryRepository(pool: Pool) {
  return {
    async cities(search: string, afterId: string | undefined, limit: number) {
      const { rows } = await pool.query<ShippingCity>(
        `SELECT id, name FROM auctions.shipping_cities
         WHERE strpos(lower(name), $1) > 0 AND ($2::uuid IS NULL OR id > $2)
         ORDER BY id LIMIT $3`,
        [search, afterId ?? null, limit],
      )

      return rows
    },

    options(lotId: string, filter: OptionFilter) {
      return findOptions(pool, lotId, filter)
    },

    quote(buyerId: string, lotId: string, id: string) {
      return findQuote(pool, buyerId, lotId, id)
    },

    async issue(
      client: PoolClient,
      buyerId: string,
      lotId: string,
      option: DeliveryOption,
      lifetimeMs: number,
    ) {
      const { point, priceMinor, estimatedDays } = option
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO auctions.delivery_quotes
          (buyer_id, lot_id, pickup_point_id, city_id, city, address, price_minor, estimated_days, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
                 date_trunc('milliseconds', statement_timestamp()) + $9 * interval '1 millisecond')
         RETURNING id`,
        [
          buyerId,
          lotId,
          point.id,
          point.cityId,
          point.city,
          point.address,
          priceMinor,
          estimatedDays,
          lifetimeMs,
        ],
      )

      if (!rows[0]) {
        throw new Error('PostgreSQL did not create the delivery quote')
      }

      return rows[0].id
    },
  }
}
