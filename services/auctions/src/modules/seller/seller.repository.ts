import type { components } from '@auction/api-client'
import type { Pool, PoolClient } from 'pg'

export type SellerProfile = components['schemas']['SaleProfile']
export type SellerInput = components['schemas']['SaleProfileInput']
export type ReviewInput = components['schemas']['ReviewInput']
export type ReviewDecision = components['schemas']['ReviewDecision']
export type SellerStatus = SellerProfile['status']
export type SellerCursor = { createdAt: string; id: string }

type ProfileRow = SellerProfile & { createdAt: Date }
type DecisionRow = Omit<ReviewDecision, 'recordedAt'> & { recordedAt: Date }

const profileFields = `
  id, display_name AS "displayName", phone, shipping_city_id AS "shippingCityId",
  accepts_dispatch_terms AS "acceptsDispatchTerms", status, version,
  review_comment AS "reviewComment"
`

const decisionFields = `
  id, seller_id AS "targetId", decision, recorded_at AS "recordedAt"
`

export function createSellerRepository(pool: Pool) {
  return {
    async ownerId(sellerId: string, client: PoolClient) {
      const result = await client.query<{ account_id: string }>(
        'SELECT account_id FROM auctions.seller_profiles WHERE id = $1',
        [sellerId],
      )

      return result.rows[0]?.account_id
    },

    async lockAccount(accountId: string, client: PoolClient) {
      await client.query(
        'SELECT id FROM auctions.accounts WHERE id = $1 FOR NO KEY UPDATE',
        [accountId],
      )
    },

    async findForOwner(accountId: string, database: Pool | PoolClient = pool) {
      const result = await database.query<SellerProfile>(
        `SELECT ${profileFields} FROM auctions.seller_profiles WHERE account_id = $1`,
        [accountId],
      )

      return result.rows[0]
    },

    async findById(sellerId: string, database: Pool | PoolClient = pool) {
      const result = await database.query<SellerProfile>(
        `SELECT ${profileFields} FROM auctions.seller_profiles WHERE id = $1`,
        [sellerId],
      )

      return result.rows[0]
    },

    async list(
      status: SellerStatus | undefined,
      cursor: SellerCursor | undefined,
      limit: number,
    ) {
      const result = await pool.query<ProfileRow>(
        `SELECT ${profileFields}, created_at AS "createdAt"
         FROM auctions.seller_profiles
         WHERE ($1::text IS NULL OR status = $1)
           AND ($2::timestamptz IS NULL OR (created_at, id) < ($2, $3::uuid))
         ORDER BY created_at DESC, id DESC
         LIMIT $4`,
        [status, cursor?.createdAt, cursor?.id, limit],
      )

      return result.rows
    },

    async hasCity(id: string, client: PoolClient) {
      const result = await client.query(
        'SELECT id FROM auctions.shipping_cities WHERE id = $1',
        [id],
      )

      return result.rowCount === 1
    },

    async insert(
      id: string,
      accountId: string,
      input: SellerInput,
      client: PoolClient,
    ) {
      const result = await client.query<SellerProfile>(
        `INSERT INTO auctions.seller_profiles
           (id, account_id, display_name, phone, shipping_city_id, accepts_dispatch_terms)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${profileFields}`,
        [
          id,
          accountId,
          input.displayName,
          input.phone,
          input.shippingCityId,
          input.acceptsDispatchTerms,
        ],
      )

      return result.rows[0]!
    },

    async changeDefaultCity(id: string, cityId: string, client: PoolClient) {
      const result = await client.query<SellerProfile>(
        `UPDATE auctions.seller_profiles
         SET shipping_city_id = $2, version = version + 1
         WHERE id = $1
         RETURNING ${profileFields}`,
        [id, cityId],
      )

      return result.rows[0]!
    },

    async replace(id: string, input: SellerInput, client: PoolClient) {
      const result = await client.query<SellerProfile>(
        `UPDATE auctions.seller_profiles
         SET display_name = $2, phone = $3, shipping_city_id = $4, status = 'pending_review',
             version = version + 1, review_comment = NULL
         WHERE id = $1
         RETURNING ${profileFields}`,
        [id, input.displayName, input.phone, input.shippingCityId],
      )

      return result.rows[0]!
    },

    async setApproval(
      accountId: string,
      isApproved: boolean,
      client: PoolClient,
    ) {
      await client.query(
        `UPDATE auctions.accounts SET seller_approved_at =
           CASE WHEN $2 THEN clock_timestamp() ELSE NULL END WHERE id = $1`,
        [accountId, isApproved],
      )
    },

    async setReview(
      sellerId: string,
      status: SellerStatus,
      reason: string | null,
      client: PoolClient,
    ) {
      await client.query(
        `UPDATE auctions.seller_profiles
         SET status = $2, review_comment = $3, version = version + 1 WHERE id = $1`,
        [sellerId, status, reason],
      )
    },

    async insertDecision(
      id: string,
      profile: SellerProfile,
      editorId: string,
      input: ReviewInput,
      client: PoolClient,
    ) {
      const result = await client.query<DecisionRow>(
        `INSERT INTO auctions.seller_profile_decisions
           (id, seller_id, editor_account_id, profile_version, decision, reason)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${decisionFields}`,
        [
          id,
          profile.id,
          editorId,
          profile.version,
          input.decision,
          input.reason,
        ],
      )

      const row = result.rows[0]!

      return { ...row, recordedAt: row.recordedAt.toISOString() }
    },

    async findDecision(id: string) {
      const result = await pool.query<DecisionRow>(
        `SELECT ${decisionFields} FROM auctions.seller_profile_decisions WHERE id = $1`,
        [id],
      )

      const row = result.rows[0]

      if (row) {
        return { ...row, recordedAt: row.recordedAt.toISOString() }
      }
    },
  }
}

export type SellerRepository = ReturnType<typeof createSellerRepository>
