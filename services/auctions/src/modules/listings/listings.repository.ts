import type { Pool, PoolClient } from 'pg'
import type {
  Category,
  Listing,
  ListingInput,
  ListingReviewInput,
  ListingStatus,
  ReviewDecision,
  Submission,
} from './listings.schemas.js'

type ListingRow = Listing & { createdAt: Date }
type SubmissionRow = Omit<Submission, 'submittedAt'> & { submittedAt: Date }
type DecisionRow = Omit<ReviewDecision, 'recordedAt'> & { recordedAt: Date }
export type ListingCursor = { createdAt: string; id: string }

type Filters = {
  ownerId?: string
  status?: ListingStatus
  categoryId?: string
}

const projection = `
  l.id, l.seller_id AS "sellerId", l.status, l.version,
  l.details || jsonb_build_object(
    'categoryId', l.category_id,
    'shippingCityId', l.shipping_city_id,
    'photoIds', COALESCE((
      SELECT jsonb_agg(p.upload_id ORDER BY p.position)
      FROM auctions.listing_photos p WHERE p.listing_id = l.id
    ), '[]'::jsonb)
  ) AS details,
  l.review_comment AS "reviewComment",
  (SELECT lot.auction_id FROM auctions.lots lot WHERE lot.id = l.public_lot_id) AS "assignedAuctionId",
  l.public_lot_id AS "publicLotId",
  l.created_at AS "createdAt"
`

export function createListingsRepository(pool: Pool) {
  async function find(id: string, ownerId?: string, client?: PoolClient) {
    if (client) {
      const locked = await client.query(
        `SELECT l.id FROM auctions.listings l
         JOIN auctions.seller_profiles s ON s.id = l.seller_id
         WHERE l.id = $1 AND ($2::uuid IS NULL OR s.account_id = $2)
         FOR NO KEY UPDATE OF l`,
        [id, ownerId ?? null],
      )

      if (!locked.rowCount) {
        return
      }
    }

    const { rows } = await (client ?? pool).query<ListingRow>(
      `SELECT ${projection}
       FROM auctions.listings l JOIN auctions.seller_profiles s ON s.id = l.seller_id
       WHERE l.id = $1 AND ($2::uuid IS NULL OR s.account_id = $2)`,
      [id, ownerId ?? null],
    )

    return rows[0]
  }

  return {
    find,
    async list(
      filters: Filters,
      cursor: ListingCursor | undefined,
      limit: number,
    ) {
      const { rows } = await pool.query<ListingRow>(
        `SELECT ${projection}
         FROM auctions.listings l JOIN auctions.seller_profiles s ON s.id = l.seller_id
         WHERE ($1::uuid IS NULL OR s.account_id = $1)
           AND ($2::text IS NULL OR l.status = $2)
           AND ($3::uuid IS NULL OR l.category_id = $3)
           AND ($4::timestamptz IS NULL OR (l.created_at, l.id) < ($4, $5::uuid))
         ORDER BY l.created_at DESC, l.id DESC LIMIT $6`,
        [
          filters.ownerId ?? null,
          filters.status ?? null,
          filters.categoryId ?? null,
          cursor?.createdAt ?? null,
          cursor?.id ?? null,
          limit,
        ],
      )

      return rows
    },

    async categories(afterId: string | undefined, limit: number) {
      const { rows } = await pool.query<Category>(
        `SELECT id, name, parent_id AS "parentId" FROM auctions.categories
         WHERE ($1::uuid IS NULL OR id > $1) ORDER BY id LIMIT $2`,
        [afterId ?? null, limit],
      )

      return rows
    },

    async sellerId(accountId: string, database: Pool | PoolClient = pool) {
      const { rows } = await database.query<{ id: string }>(
        'SELECT id FROM auctions.seller_profiles WHERE account_id = $1',
        [accountId],
      )

      return rows[0]?.id
    },

    async lockApprovedSeller(client: PoolClient, sellerId: string) {
      // Как при правке профиля, сначала блокируем аккаунт, затем профиль.
      // FOR SHARE разрешает параллельную работу с разными вещами продавца.
      const { rows } = await client.query<{ shippingCityId: string }>(
        `SELECT s.shipping_city_id AS "shippingCityId"
         FROM auctions.accounts a JOIN auctions.seller_profiles s ON s.account_id = a.id
         WHERE s.id = $1 AND a.seller_approved_at IS NOT NULL AND s.status = 'approved'
         FOR SHARE OF a, s`,
        [sellerId],
      )

      return rows[0]
    },

    async hasCategory(client: PoolClient, id: string) {
      const result = await client.query(
        'SELECT 1 FROM auctions.categories WHERE id = $1',
        [id],
      )

      return result.rowCount === 1
    },

    async hasCities(client: PoolClient, ids: string[]) {
      const result = await client.query(
        'SELECT id FROM auctions.shipping_cities WHERE id = ANY($1::uuid[])',
        [ids],
      )

      return result.rowCount === ids.length
    },

    async hasPhotos(
      client: PoolClient,
      ownerId: string,
      photoIds: string[],
      listingId: string | null,
    ) {
      const result = await client.query(
        `SELECT u.id FROM auctions.uploads u
         WHERE u.account_id = $1 AND u.id = ANY($2::uuid[])
           AND u.purpose = 'listing_photo' AND u.status = 'ready'
           AND (u.expires_at > clock_timestamp() OR EXISTS (
             SELECT 1 FROM auctions.listing_photos p
             WHERE p.listing_id = $3 AND p.upload_id = u.id
           ))`,
        [ownerId, photoIds, listingId],
      )

      return result.rowCount === photoIds.length
    },

    async saveDetails(
      client: PoolClient,
      id: string,
      sellerId: string,
      input: ListingInput,
      isNew: boolean,
    ) {
      const { photoIds, categoryId, shippingCityId, ...details } = input

      if (isNew) {
        await client.query(
          `INSERT INTO auctions.listings (id, seller_id, category_id, shipping_city_id, details)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, sellerId, categoryId, shippingCityId, details],
        )
      } else {
        await client.query(
          `UPDATE auctions.listings SET category_id = $2, shipping_city_id = $3,
             details = $4, version = version + 1 WHERE id = $1`,
          [id, categoryId, shippingCityId, details],
        )
        await client.query(
          'DELETE FROM auctions.listing_photos WHERE listing_id = $1',
          [id],
        )
      }

      await client.query(
        `INSERT INTO auctions.listing_photos (listing_id, upload_id, position)
         SELECT $1, photo_id, position FROM unnest($2::uuid[]) WITH ORDINALITY AS p(photo_id, position)`,
        [id, photoIds],
      )
    },

    async createSubmission(client: PoolClient, id: string, listing: Listing) {
      await client.query(
        `UPDATE auctions.listings SET status = 'submitted', review_comment = NULL,
           shipping_city_id = $2, details = jsonb_set(details, '{destinations}', $3::jsonb),
           version = version + 1 WHERE id = $1`,
        [
          listing.id,
          listing.details.shippingCityId,
          JSON.stringify(listing.details.destinations),
        ],
      )
      await client.query(
        `INSERT INTO auctions.listing_submissions (id, listing_id, version, details)
         VALUES ($1, $2, $3, $4)`,
        [id, listing.id, listing.version + 1, listing.details],
      )
    },

    async submission(id: string) {
      const { rows } = await pool.query<SubmissionRow>(
        `SELECT id, listing_id AS "listingId", 'submitted' AS status,
           submitted_at AS "submittedAt" FROM auctions.listing_submissions WHERE id = $1`,
        [id],
      )

      const row = rows[0]

      if (row) {
        return { ...row, submittedAt: row.submittedAt.toISOString() }
      }
    },

    async recordDecision(
      client: PoolClient,
      id: string,
      listing: Listing,
      editorId: string,
      input: ListingReviewInput,
      status: ListingStatus,
      categoryId: string,
    ) {
      await client.query(
        `INSERT INTO auctions.listing_decisions
           (id, listing_id, submitted_version, editor_account_id, decision, reason, category_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          id,
          listing.id,
          listing.version,
          editorId,
          input.decision,
          input.reason ?? null,
          input.decision === 'approve' ? categoryId : null,
        ],
      )
      await client.query(
        `UPDATE auctions.listings SET status = $2, review_comment = $3,
           category_id = $4, version = version + 1 WHERE id = $1`,
        [listing.id, status, input.reason ?? null, categoryId],
      )
    },

    async decision(id: string) {
      const { rows } = await pool.query<DecisionRow>(
        `SELECT id, listing_id AS "targetId", decision, recorded_at AS "recordedAt"
         FROM auctions.listing_decisions WHERE id = $1`,
        [id],
      )

      const row = rows[0]

      if (row) {
        return { ...row, recordedAt: row.recordedAt.toISOString() }
      }
    },
  }
}
