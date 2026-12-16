import { randomUUID } from 'node:crypto'
import { databaseTime, withTransaction } from '@auction/postgres'
import type { Pool } from 'pg'
import { otpAttemptLimits } from '../../../constants/auth-limits.js'
import { otpDeliveryTiming } from '../../../constants/timing.js'
import { createOtpCipher } from './otp-cipher.js'

type Delivery = {
  recipient: string
  encryptedCode: string
  expiresAt: Date
  sessionId: string | null
  deliveredAt: Date | null
  availableAt: Date
  leaseUntil: Date | null
  attemptCount: number
  failureCode: string | null
}

export function createOtpDelivery(pool: Pool, secret: string) {
  const { decryptCode } = createOtpCipher(secret)

  return {
    async claim(id: string) {
      return withTransaction(pool, async (client) => {
        const {
          rows: [job],
        } = await client.query<Delivery>(
          `SELECT challenge.email AS recipient, challenge.expires_at AS "expiresAt",
                  challenge.session_id AS "sessionId", delivery.encrypted_code AS "encryptedCode",
                  delivery.delivered_at AS "deliveredAt", delivery.available_at AS "availableAt",
                  delivery.lease_until AS "leaseUntil", delivery.attempt_count AS "attemptCount",
                  delivery.failure_code AS "failureCode"
             FROM auctions.email_challenge_outbox AS delivery
             JOIN auctions.email_challenges AS challenge ON challenge.id = delivery.challenge_id
            WHERE challenge.id = $1 FOR NO KEY UPDATE OF delivery`,
          [id],
        )

        if (job?.failureCode) {
          return { kind: 'exhausted' } as const
        }

        const now = await databaseTime(client)

        if (!job || job.deliveredAt || job.sessionId || job.expiresAt <= now) {
          return { kind: 'finished' } as const
        }

        const readyAt = Math.max(
          job.availableAt.getTime(),
          job.leaseUntil?.getTime() ?? 0,
        )

        const waitMs =
          Math.min(readyAt, job.expiresAt.getTime()) - now.getTime()

        if (waitMs > 0) {
          return { kind: 'deferred', retryAfterMs: waitMs } as const
        }

        if (job.attemptCount >= otpAttemptLimits.delivery) {
          return { kind: 'exhausted' } as const
        }

        let code: string

        try {
          code = decryptCode(id, job.encryptedCode)
        } catch {
          await client.query(
            `UPDATE auctions.email_challenge_outbox
                SET failure_code = 'invalid_encrypted_code', lease_id = NULL, lease_until = NULL
              WHERE challenge_id = $1`,
            [id],
          )

          return { kind: 'exhausted' } as const
        }

        const leaseId = randomUUID()
        await client.query(
          `UPDATE auctions.email_challenge_outbox
              SET lease_id = $2, lease_until = $3, attempt_count = attempt_count + 1
            WHERE challenge_id = $1`,
          [id, leaseId, new Date(now.getTime() + otpDeliveryTiming.leaseMs)],
        )

        return {
          kind: 'ready',
          leaseId,
          recipient: job.recipient,
          code,
          expiresAt: job.expiresAt.toISOString(),
        } as const
      })
    },
    async finish(id: string, leaseId: string, delivered: boolean) {
      const result = await pool.query(
        `UPDATE auctions.email_challenge_outbox
            SET delivered_at = CASE WHEN $3 THEN clock_timestamp() ELSE NULL END,
                available_at = clock_timestamp() + $4 * interval '1 millisecond',
                lease_id = NULL, lease_until = NULL
          WHERE challenge_id = $1 AND lease_id = $2`,
        [id, leaseId, delivered, otpDeliveryTiming.retryDelayMs],
      )

      return result.rowCount === 1
    },
  }
}
