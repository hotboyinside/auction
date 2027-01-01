import type { LotWonEvent } from '@auction/event-contracts'
import type { Pool, PoolClient } from 'pg'
import type {
  BuyerOrder,
  FulfillmentContact,
  Order,
  OrderPerspective,
} from './orders.schemas.js'

export type OrderRow = Pick<
  Order,
  | 'id'
  | 'lotId'
  | 'auctionId'
  | 'version'
  | 'currency'
  | 'lotPriceMinor'
  | 'deliveryMinor'
  | 'totalMinor'
  | 'status'
  | 'paymentStatus'
> & {
  buyerId: string
  sellerId: string
  sellerAccountId: string
  finalizedAt: Date
  payBy: Date
  isBeforeDeadline: boolean
  deliveryPoint: BuyerOrder['deliveryPoint']
  fulfillmentContact: FulfillmentContact | null
}

export type OrderCursor = { finalizedAt: string; id: string }

const projection = `id, version, lot_id AS "lotId", auction_id AS "auctionId",
   buyer_id AS "buyerId", seller_id AS "sellerId", seller_account_id AS "sellerAccountId",
   status, payment_status AS "paymentStatus", currency,
   to_jsonb(lot_price_minor) AS "lotPriceMinor", to_jsonb(delivery_minor) AS "deliveryMinor",
   to_jsonb(total_minor) AS "totalMinor", finalized_at AS "finalizedAt", pay_by AS "payBy",
   clock_timestamp() < pay_by AS "isBeforeDeadline",
   delivery_point AS "deliveryPoint", fulfillment_contact AS "fulfillmentContact"`

export async function insertVictoryOrder(
  client: PoolClient,
  sale: LotWonEvent['payload'],
) {
  await client.query(
    `INSERT INTO deals.orders (
      outcome_id, lot_id, auction_id, buyer_id, seller_id, seller_account_id, title, contents,
      lot_price_minor, delivery_quote_id, delivery_point, delivery_minor, total_minor, currency,
      finalized_at, pay_by
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14,
      $15::timestamptz, $15::timestamptz + interval '72 hours'
    ) ON CONFLICT (outcome_id) DO NOTHING`,
    [
      sale.outcomeId,
      sale.lotId,
      sale.auctionId,
      sale.buyerId,
      sale.sellerId,
      sale.sellerAccountId,
      sale.title,
      sale.contents,
      sale.lotPriceMinor,
      sale.deliveryQuoteId,
      JSON.stringify(sale.deliveryPoint),
      sale.deliveryMinor,
      sale.totalMinor,
      sale.currency,
      sale.finalizedAt,
    ],
  )
}

export function createOrdersRepository(pool: Pool) {
  return {
    async list(
      actorId: string,
      perspective: OrderPerspective,
      cursor: OrderCursor | undefined,
      limit: number,
    ) {
      const owner = perspective === 'buyer' ? 'buyer_id' : 'seller_account_id'
      const { rows } = await pool.query<OrderRow>(
        `SELECT ${projection} FROM deals.orders
         WHERE ${owner} = $1 AND ($2::timestamptz IS NULL OR (finalized_at, id) < ($2, $3::uuid))
         ORDER BY finalized_at DESC, id DESC LIMIT $4`,
        [actorId, cursor?.finalizedAt ?? null, cursor?.id ?? null, limit],
      )

      return rows
    },
    async find(orderId: string, client: PoolClient | Pool = pool) {
      const { rows } = await client.query<OrderRow>(
        `SELECT ${projection} FROM deals.orders WHERE id = $1`,
        [orderId],
      )

      return rows[0]
    },
    async lockBuyerOrder(client: PoolClient, orderId: string, buyerId: string) {
      const { rowCount } = await client.query(
        `SELECT 1 FROM deals.orders WHERE id = $1 AND buyer_id = $2 FOR NO KEY UPDATE`,
        [orderId, buyerId],
      )

      return rowCount === 1
    },
    async lookup(outcomeId: string, buyerId: string) {
      const { rows } = await pool.query<{ orderId: string; payBy: Date }>(
        `SELECT id AS "orderId", pay_by AS "payBy" FROM deals.orders
         WHERE outcome_id = $1 AND buyer_id = $2`,
        [outcomeId, buyerId],
      )

      return rows[0]
    },
    async updateContact(
      client: PoolClient,
      orderId: string,
      contact: FulfillmentContact,
    ) {
      const result = await client.query(
        `UPDATE deals.orders SET fulfillment_contact = $2::jsonb, version = version + 1
          WHERE id = $1 AND status = 'awaiting_payment' AND payment_status = 'unpaid'
            AND clock_timestamp() < pay_by`,
        [orderId, JSON.stringify(contact)],
      )

      return result.rowCount === 1
    },
  }
}
