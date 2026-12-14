import type { Pool, PoolClient } from 'pg'

export type UploadInput = {
  purpose: 'listing_photo'
  contentType: 'image/jpeg' | 'image/png' | 'image/webp'
  byteSize: number
  digest: string
}

export type Upload = UploadInput & {
  id: string
  status: 'processing' | 'ready'
  expiresAt: Date
  isExpired: boolean
  isAttached: boolean
}

const projection = `
  id, purpose, content_type AS "contentType", byte_size AS "byteSize",
  content_sha256 AS digest, status, expires_at AS "expiresAt",
  expires_at <= clock_timestamp() AS "isExpired",
  EXISTS (SELECT 1 FROM auctions.listing_photos p WHERE p.upload_id = u.id) AS "isAttached"
`

export function createUploadsRepository(pool: Pool) {
  return {
    async reserve(
      client: PoolClient,
      id: string,
      accountId: string,
      upload: UploadInput,
    ) {
      await client.query(
        `INSERT INTO auctions.uploads (id, account_id, purpose, content_type, byte_size, content_sha256)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          id,
          accountId,
          upload.purpose,
          upload.contentType,
          upload.byteSize,
          upload.digest,
        ],
      )
    },

    async find(accountId: string, id: string) {
      const result = await pool.query<Upload>(
        `SELECT ${projection} FROM auctions.uploads u WHERE id = $1 AND account_id = $2`,
        [id, accountId],
      )

      return result.rows[0]
    },

    async markReady(accountId: string, id: string) {
      const result = await pool.query<Upload>(
        `UPDATE auctions.uploads u SET status = 'ready'
         WHERE id = $1 AND account_id = $2 AND status = 'processing'
           AND expires_at > clock_timestamp()
         RETURNING ${projection}`,
        [id, accountId],
      )

      return result.rows[0]
    },
  }
}
