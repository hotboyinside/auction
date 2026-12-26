import { escapeLiteral, type Pool, type PoolClient } from 'pg'
import {
  withdrawalReasonCodes,
  type PublicReasonCode,
} from '../../constants/auction-reasons.js'
import {
  auctionPublicationStatuses,
  auctionStatuses,
  type AuctionStatus,
} from '@auction/api-client/auction-statuses'
import { lotStatuses, type LotStatus } from '@auction/api-client/lot-statuses'
import type { ListingInput } from '../listings/listings.schemas.js'
import type { AuctionDraft, AuctionDraftInput } from './auctions.schemas.js'

export type AuctionCursor = { createdAt: string; id: string }
type StoredDetails = Omit<AuctionDraftInput, 'listings'> & {
  listingIds: string[]
}
type AuctionRow = Omit<AuctionDraft, 'details'> & {
  details: StoredDetails
  createdAt: Date
  listingVersions: Record<string, number>
}
type ListingRow = {
  id: string
  sellerId: string
  version: number
  status: string
  details: Omit<ListingInput, 'photoIds'>
}

const draftSql = escapeLiteral(auctionPublicationStatuses.draft)
const publishedSql = escapeLiteral(auctionPublicationStatuses.published)
const projection = `id, version, details, created_at AS "createdAt", listing_versions AS "listingVersions",
  CASE WHEN publication_id IS NULL THEN ${draftSql} ELSE ${publishedSql} END AS status,
  CASE WHEN publication_id IS NOT NULL THEN id ELSE NULL END AS "publicAuctionId"`

export function createAuctionsRepository(pool: Pool) {
  return {
    async list(
      status: AuctionDraft['status'] | undefined,
      cursor: AuctionCursor | undefined,
      limit: number,
    ) {
      const { rows } = await pool.query<AuctionRow>(
        `SELECT ${projection} FROM auctions.auction_events
          WHERE (
              $1::text IS NULL
              OR ($1 = ${draftSql} AND publication_id IS NULL)
              OR ($1 = ${publishedSql} AND publication_id IS NOT NULL)
            )
            AND ($2::timestamptz IS NULL OR (created_at, id) < ($2, $3::uuid))
          ORDER BY created_at DESC, id DESC LIMIT $4`,
        [status ?? null, cursor?.createdAt ?? null, cursor?.id ?? null, limit],
      )

      return rows
    },

    async find(id: string, client?: PoolClient) {
      const { rows } = await (client ?? pool).query<AuctionRow>(
        `SELECT ${projection} FROM auctions.auction_events WHERE id = $1
          ${client ? 'FOR NO KEY UPDATE' : ''}`,
        [id],
      )

      return rows[0]
    },

    async saveDraft(
      client: PoolClient,
      id: string,
      actorId: string,
      details: StoredDetails,
      versions: Record<string, number>,
      isNew: boolean,
    ) {
      const values = [id, actorId, details, versions]

      if (isNew) {
        await client.query(
          `INSERT INTO auctions.auction_events(id, created_by, updated_by, details, listing_versions)
           VALUES ($1, $2, $2, $3, $4)`,
          values,
        )
      } else {
        await client.query(
          `UPDATE auctions.auction_events SET updated_by = $2, details = $3, listing_versions = $4,
             version = version + 1 WHERE id = $1`,
          values,
        )
      }
    },

    async lockListings(client: PoolClient, ids: string[]) {
      // Порядок блокировки для двух пересекающихся подборок независим от порядка показа.
      const { rows } = await client.query<ListingRow>(
        `SELECT id, version, status, seller_id AS "sellerId",
           details || jsonb_build_object('categoryId', category_id, 'shippingCityId', shipping_city_id) AS details
         FROM auctions.listings WHERE id = ANY($1::uuid[]) ORDER BY id FOR NO KEY UPDATE`,
        [ids],
      )

      return rows
    },

    async lockSellers(client: PoolClient, sellerIds: string[]) {
      // Профиль меняется под блокировкой аккаунта. После ожидания читаем актуальные допуски.
      const { rows } = await client.query<{ id: string }>(
        `SELECT a.id FROM auctions.accounts a
         JOIN auctions.seller_profiles s ON s.account_id = a.id
         WHERE s.id = ANY($1::uuid[]) AND a.seller_approved_at IS NOT NULL
         ORDER BY a.id FOR SHARE OF a`,
        [sellerIds],
      )

      if (rows.length !== sellerIds.length) {
        return false
      }

      const result = await client.query(
        `SELECT id FROM auctions.seller_profiles WHERE id = ANY($1::uuid[])
           AND status = 'approved' AND accepts_dispatch_terms ORDER BY id FOR SHARE`,
        [sellerIds],
      )

      return result.rowCount === sellerIds.length
    },

    async lockCities(client: PoolClient, cityIds: string[]) {
      const result = await client.query(
        'SELECT * FROM auctions.lock_publication_cities($1::uuid[])',
        [cityIds],
      )

      return result.rowCount === cityIds.length
    },

    async publish(
      client: PoolClient,
      auctionId: string,
      actorId: string,
      publicationId: string,
      listingIds: string[],
    ) {
      const {
        rows: [publication],
      } = await client.query<{ publishedAt: Date }>(
        `UPDATE auctions.auction_events SET publication_id = $3, published_by = $2,
           published_at = statement_timestamp(), status = $4, public_version = 1, version = version + 1
         WHERE id = $1 AND (details ->> 'startsAt')::timestamptz > statement_timestamp()
         RETURNING published_at AS "publishedAt"`,
        [auctionId, actorId, publicationId, auctionStatuses.scheduled],
      )

      if (!publication) {
        return
      }

      await client.query(
        `INSERT INTO auctions.lots(auction_id, position, listing_id, listing_version, seller_id, details)
         SELECT $1, p.position, l.id, l.version, l.seller_id,
           l.details || jsonb_build_object(
             'categoryId', l.category_id, 'shippingCityId', l.shipping_city_id,
             'sellerDisplayName', s.display_name
           )
         FROM unnest($2::uuid[]) WITH ORDINALITY p(id, position)
         JOIN auctions.listings l ON l.id = p.id
         JOIN auctions.seller_profiles s ON s.id = l.seller_id`,
        [auctionId, listingIds],
      )
      await client.query(
        `INSERT INTO auctions.lot_photos(lot_id, upload_id, position)
         SELECT lot.id, p.upload_id, p.position
         FROM auctions.lots lot JOIN auctions.listing_photos p ON p.listing_id = lot.listing_id
         WHERE lot.auction_id = $1`,
        [auctionId],
      )
      await client.query(
        `UPDATE auctions.listings l SET status = 'assigned', public_lot_id = lot.id, version = l.version + 1
         FROM auctions.lots lot WHERE lot.auction_id = $1 AND l.id = lot.listing_id`,
        [auctionId],
      )

      const notifications = await client.query<{ id: string }>(
        `INSERT INTO auctions.publication_notifications(auction_id, account_id)
         SELECT DISTINCT lot.auction_id, s.account_id FROM auctions.lots lot
         JOIN auctions.seller_profiles s ON s.id = lot.seller_id
         WHERE lot.auction_id = $1 RETURNING id`,
        [auctionId],
      )

      return {
        publishedAt: publication.publishedAt,
        notifications: notifications.rows,
      }
    },

    async publication(id: string) {
      const { rows } = await pool.query<{
        id: string
        auctionId: string
        publishedAt: Date
      }>(
        `SELECT publication_id AS id, id AS "auctionId", published_at AS "publishedAt"
         FROM auctions.auction_events WHERE publication_id = $1`,
        [id],
      )

      return rows[0]
    },

    async lockLot(client: PoolClient, lotId: string) {
      // Снятие и открытие лота сериализуются по одной строке аукциона.
      await client.query(
        `SELECT id FROM auctions.auction_events
         WHERE id = (SELECT auction_id FROM auctions.lots WHERE id = $1) FOR NO KEY UPDATE`,
        [lotId],
      )
      const { rows } = await client.query<{
        status: LotStatus
        version: number
        auctionStatus: AuctionStatus
      }>(
        `SELECT l.status, l.version, a.status AS "auctionStatus" FROM auctions.lots l
         JOIN auctions.auction_events a ON a.id = l.auction_id WHERE l.id = $1 FOR NO KEY UPDATE OF l`,
        [lotId],
      )

      return rows[0]
    },

    async withdraw(
      client: PoolClient,
      id: string,
      lotId: string,
      actorId: string,
      reason: string,
    ) {
      // Обе части WITH видят один снимок. Снимаемый лот в нём ещё scheduled.
      const { rows } = await client.query<{ status: AuctionStatus }>(
        `WITH withdrawn AS (
           UPDATE auctions.lots SET status = $2, version = version + 1 WHERE id = $1 RETURNING auction_id
         )
         UPDATE auctions.auction_events a
         SET public_version = public_version + 1,
             status = CASE
               WHEN a.status = $3 AND NOT EXISTS (
                 SELECT 1 FROM auctions.lots l
                 WHERE l.auction_id = a.id AND l.id <> $1 AND l.status = $4
               ) THEN $5
               ELSE a.status
             END
         WHERE a.id = (SELECT auction_id FROM withdrawn)
         RETURNING a.status`,
        [
          lotId,
          lotStatuses.cancelled,
          auctionStatuses.scheduled,
          lotStatuses.scheduled,
          auctionStatuses.cancelled,
        ],
      )

      const publicReasonCode =
        rows[0]?.status === auctionStatuses.cancelled
          ? withdrawalReasonCodes.auction
          : withdrawalReasonCodes.lot

      await client.query(
        `INSERT INTO auctions.lot_withdrawals(id, lot_id, editor_account_id, reason, public_reason_code)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, lotId, actorId, reason, publicReasonCode],
      )
    },

    async withdrawal(id: string) {
      const { rows } = await pool.query<{
        id: string
        lotId: string
        version: number
        recordedAt: Date
        publicReasonCode: PublicReasonCode
      }>(
        `SELECT w.id, w.lot_id AS "lotId", l.version, w.recorded_at AS "recordedAt", w.public_reason_code AS "publicReasonCode"
         FROM auctions.lot_withdrawals w JOIN auctions.lots l ON l.id = w.lot_id WHERE w.id = $1`,
        [id],
      )

      return rows[0]
    },
  }
}
