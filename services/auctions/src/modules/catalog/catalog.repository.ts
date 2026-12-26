import { escapeLiteral, type Pool } from 'pg'
import type { PublicReasonCode } from '../../constants/auction-reasons.js'
import { activeAuctionStatuses } from '@auction/api-client/auction-statuses'
import type {
  Auction,
  AuctionSummary,
  CatalogQuery,
  Category,
  Lot,
  LotSummary,
} from './catalog.schemas.js'

export type AuctionCursor = Pick<AuctionSummary, 'startsAt' | 'id'>
type AuctionRow = Omit<AuctionSummary, 'publicUrl'>
type AuctionDetails = AuctionRow & Pick<Auction, 'description' | 'rules'>
type LotRow = Omit<LotSummary, 'publicUrl' | 'thumbnailUrl'> & {
  thumbnailKey: string | null
}
type LotDetails = Omit<Lot, 'publicUrl' | 'photoUrls' | 'live'> & {
  photoKeys: string[]
  version: number
  status: LotSummary['status']
  withdrawnAt: Date | null
  publicReasonCode: PublicReasonCode | null
}

// Сохраняем условие частичного индекса auction_events_catalog из миграции 014.
const activeStatusesSql = activeAuctionStatuses.map(escapeLiteral).join(', ')

const auctionColumns = `id, status, details ->> 'title' AS title,
  details ->> 'startsAt' AS "startsAt", details ->> 'timeZone' AS "timeZone"`

const lotColumns = `l.id, l.auction_id AS "auctionId", l.position, l.status,
  l.details ->> 'title' AS title, l.details -> 'startPriceMinor' AS "startPriceMinor"`

const readyPhotos = `SELECT p.public_key FROM auctions.lot_photos p
  WHERE p.lot_id = l.id AND p.published_at IS NOT NULL ORDER BY p.position`

export function createCatalogRepository(pool: Pool) {
  return {
    async categories(afterId: string | undefined, limit: number) {
      const { rows } = await pool.query<Category>(
        `SELECT id, name, parent_id AS "parentId" FROM auctions.categories
         WHERE ($1::uuid IS NULL OR id > $1) ORDER BY id LIMIT $2`,
        [afterId ?? null, limit],
      )

      return rows
    },

    async listAuctions(
      status: CatalogQuery['status'],
      cursor: AuctionCursor | undefined,
      limit: number,
    ) {
      const { rows } = await pool.query<AuctionRow>(
        `SELECT ${auctionColumns}
         FROM auctions.auction_events
         WHERE publication_id IS NOT NULL AND status IN (${activeStatusesSql})
           AND ($1::text IS NULL OR status = $1)
           AND ($2::text IS NULL OR ((details ->> 'startsAt') COLLATE "C", id) > ($2, $3::uuid))
         ORDER BY (details ->> 'startsAt') COLLATE "C", id LIMIT $4`,
        [status ?? null, cursor?.startsAt ?? null, cursor?.id ?? null, limit],
      )

      return rows
    },

    async getAuction(id: string) {
      const { rows } = await pool.query<AuctionDetails>(
        `SELECT ${auctionColumns}, details ->> 'description' AS description,
                details -> 'rules' AS rules
         FROM auctions.auction_events WHERE id = $1 AND publication_id IS NOT NULL`,
        [id],
      )

      return rows[0]
    },

    async listLots(auctionId: string, afterPosition: number, limit: number) {
      // Существующее событие с пустой страницей отличается от скрытого черновика.
      const { rows } = await pool.query<LotRow | { id: null }>(
        `SELECT ${lotColumns}, (${readyPhotos} LIMIT 1) AS "thumbnailKey"
         FROM auctions.auction_events a
         LEFT JOIN auctions.lots l ON l.auction_id = a.id AND l.position > $2
         WHERE a.id = $1 AND a.publication_id IS NOT NULL
         ORDER BY l.position LIMIT $3`,
        [auctionId, afterPosition, limit],
      )

      if (rows.length === 0) {
        return
      }

      return rows.filter((row) => row.id !== null)
    },

    async getLot(id: string) {
      const { rows } = await pool.query<LotDetails>(
        `SELECT ${lotColumns}, l.version,
                l.details ->> 'description' AS description,
                l.details ->> 'condition' AS condition,
                l.details ->> 'provenance' AS provenance,
                l.details ->> 'contents' AS contents,
                l.details -> 'bidStepMinor' AS "bidStepMinor",
                jsonb_build_object('displayName', COALESCE(l.details ->> 'sellerDisplayName', 'Продавец')) AS seller,
                jsonb_build_object('id', c.id, 'name', c.name, 'parentId', c.parent_id) AS category,
                ARRAY(${readyPhotos}) AS "photoKeys",
                w.recorded_at AS "withdrawnAt", w.public_reason_code AS "publicReasonCode"
         FROM auctions.lots l
         JOIN auctions.auction_events a ON a.id = l.auction_id
         JOIN auctions.categories c ON c.id = (l.details ->> 'categoryId')::uuid
         LEFT JOIN auctions.lot_withdrawals w ON w.lot_id = l.id
         WHERE l.id = $1 AND a.publication_id IS NOT NULL`,
        [id],
      )

      return rows[0]
    },
  }
}
