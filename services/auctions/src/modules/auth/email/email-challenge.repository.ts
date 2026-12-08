import type { Pool } from 'pg'
import type { EmailChallengeStore } from './email-challenge.service.js'

export function createEmailChallengeStore(
  pool: Pick<Pool, 'connect'>,
): EmailChallengeStore {
  return {
    async withRequest(input, operation) {
      const client = await pool.connect()
      let rollbackFailed = false

      try {
        await client.query('BEGIN')

        // Все выдачи кода берут блокировки в одинаковом порядке.
        for (const scope of [
          'email:' + input.email,
          'guest:' + input.guestId,
          'ip:' + input.clientScope,
        ]) {
          await client.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
            [scope],
          )
        }

        const {
          rows: [clock],
        } = await client.query<{ now: Date }>('SELECT clock_timestamp() AS now')

        if (!clock) {
          throw new Error('PostgreSQL did not return its current time')
        }

        const result = await operation(
          {
            async find() {
              const { rows } = await client.query(
                `SELECT id, email, return_to AS "returnTo", expires_at AS "expiresAt",
                      resend_after AS "resendAfter"
               FROM auctions.email_challenges WHERE guest_id = $1 AND request_key = $2`,
                [input.guestId, input.requestKey],
              )

              return rows[0]
            },
            async recent(since) {
              const {
                rows: [recent],
              } = await client.query(
                `SELECT count(*) FILTER (WHERE guest_id = $1)::int AS "guestCount",
                      count(*) FILTER (WHERE email = $2)::int AS "emailCount",
                      count(*) FILTER (WHERE client_scope = $3)::int AS "clientCount",
                      max(resend_after) FILTER (WHERE email = $2) AS "emailResendAfter"
               FROM auctions.email_challenges
               WHERE created_at > $4 AND (guest_id = $1 OR email = $2 OR client_scope = $3)`,
                [input.guestId, input.email, input.clientScope, since],
              )

              return recent
            },
            async insert(challenge, createdAt, codeDigest) {
              await client.query(
                `INSERT INTO auctions.email_challenges
                 (id, guest_id, request_key, email, client_scope, return_to, created_at, expires_at, resend_after, code_digest)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
                [
                  challenge.id,
                  input.guestId,
                  input.requestKey,
                  challenge.email,
                  input.clientScope,
                  challenge.returnTo,
                  createdAt,
                  challenge.expiresAt,
                  challenge.resendAfter,
                  codeDigest,
                ],
              )
            },
            async enqueue(challengeId, encryptedCode) {
              await client.query(
                'INSERT INTO auctions.email_challenge_outbox (challenge_id, encrypted_code) VALUES ($1, $2)',
                [challengeId, encryptedCode],
              )
            },
          },
          clock.now,
        )

        await client.query('COMMIT')

        return result
      } catch (error) {
        try {
          await client.query('ROLLBACK')
        } catch {
          rollbackFailed = true
        }

        throw error
      } finally {
        client.release(rollbackFailed)
      }
    },
  }
}
