import type { Pool } from 'pg'
import { rabbitEventTypes, rabbitExchanges } from '@auction/event-contracts'
import { createOutbox } from '@auction/messaging'
import { databaseTime, withTransaction } from '@auction/postgres'
import type { EmailChallengeStore } from './email-challenge.service.js'

export function createEmailChallengeStore(
  pool: Pick<Pool, 'connect' | 'query'>,
): EmailChallengeStore {
  const outbox = createOutbox(pool, 'auctions')

  return {
    async withRequest(input, operation) {
      return withTransaction(pool, async (client) => {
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

        const now = await databaseTime(client)

        return operation(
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
            async enqueue(challengeId, encryptedCode, createdAt) {
              await client.query(
                'INSERT INTO auctions.email_challenge_outbox (challenge_id, encrypted_code) VALUES ($1, $2)',
                [challengeId, encryptedCode],
              )
              await outbox.enqueue(client, {
                exchange: rabbitExchanges.emailOtp,
                envelope: {
                  id: challengeId,
                  type: rabbitEventTypes.otpSend,
                  version: 1,
                  occurredAt: createdAt.toISOString(),
                  payload: { challengeId },
                },
              })
            },
          },
          now,
        )
      })
    },
  }
}
