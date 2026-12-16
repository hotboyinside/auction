import type { Pool } from 'pg'
import { photoPublicationTiming } from '../../constants/uploads.js'

type PendingPhoto = {
  uploadId: string
  publicKey: string
  digest: string
}

export function createPhotoPublicationRepository(pool: Pool) {
  return {
    async claim() {
      // Блокировку отпускаем до запроса в S3. При сбое задание снова станет доступно.
      const result = await pool.query<PendingPhoto>(
        `WITH pending AS (
           SELECT public_key FROM auctions.lot_photos
           WHERE published_at IS NULL AND next_attempt_at <= now()
           ORDER BY next_attempt_at, public_key
           LIMIT 1 FOR UPDATE SKIP LOCKED
         )
         UPDATE auctions.lot_photos p
         SET next_attempt_at = now() + $1 * interval '1 millisecond'
         FROM pending, auctions.uploads u
         WHERE p.public_key = pending.public_key AND u.id = p.upload_id
         RETURNING p.public_key AS "publicKey", p.upload_id AS "uploadId",
                   u.content_sha256 AS digest`,
        [photoPublicationTiming.leaseMs],
      )

      return result.rows[0]
    },

    async markPublished(publicKey: string) {
      await pool.query(
        `UPDATE auctions.lot_photos SET published_at = now()
         WHERE public_key = $1 AND published_at IS NULL`,
        [publicKey],
      )
    },
  }
}
