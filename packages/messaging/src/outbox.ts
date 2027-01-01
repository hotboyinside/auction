import { randomUUID } from 'node:crypto'
import { readEventEnvelope, type EventEnvelope } from '@auction/event-contracts'
import type { Pool, PoolClient } from 'pg'
import {
  deliverySettings,
  retryDelayMs,
  type MessagingSchema,
} from './settings.js'

export type OutboxMessage = { exchange: string; envelope: EventEnvelope }
export type PublishMessage = (message: OutboxMessage) => Promise<void>

export class PublishError extends Error {
  constructor(
    readonly code: 'unroutable' | 'confirm_timeout' | 'not_confirmed',
  ) {
    super(code)
    this.name = 'PublishError'
  }
}

export function createOutbox(
  pool: Pick<Pool, 'query'>,
  schema: MessagingSchema,
) {
  const table =
    schema === 'auctions' ? 'auctions.message_outbox' : 'deals.message_outbox'

  return {
    async enqueue(client: PoolClient, message: OutboxMessage) {
      const envelope = readEventEnvelope(message.envelope)

      if (!envelope || !message.exchange) {
        throw new TypeError('Invalid outbox message')
      }

      await client.query(
        `INSERT INTO ${table} (id, exchange, envelope) VALUES ($1, $2, $3::jsonb)`,
        [envelope.id, message.exchange, JSON.stringify(envelope)],
      )
    },
    async publishNext(publish: PublishMessage, exchanges?: readonly string[]) {
      const leaseId = randomUUID()
      const {
        rows: [job],
      } = await pool.query<OutboxMessage & { id: string; attempts: number }>(
        `WITH next AS (
           SELECT id FROM ${table}
           WHERE published_at IS NULL AND quarantined_at IS NULL
             AND available_at <= clock_timestamp()
             AND (lease_until IS NULL OR lease_until <= clock_timestamp())
             AND ($3::text[] IS NULL OR exchange = ANY($3))
           ORDER BY available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
         )
         UPDATE ${table} AS job
         SET lease_id = $1, lease_until = clock_timestamp() + $2 * interval '1 millisecond',
             attempts = job.attempts + 1
         FROM next WHERE job.id = next.id
         RETURNING job.id, job.exchange, job.envelope, job.attempts`,
        [leaseId, deliverySettings.leaseMs, exchanges ?? null],
      )

      if (!job) {
        return { kind: 'idle' } as const
      }

      try {
        await publish(job)
      } catch (error) {
        const code =
          error instanceof PublishError ? error.code : 'publisher_unavailable'

        const shouldQuarantine = job.attempts >= deliverySettings.maxAttempts
        const failure = await pool.query(
          `UPDATE ${table} SET lease_id = NULL, lease_until = NULL, last_error = $3,
             quarantined_at = CASE WHEN $4 THEN clock_timestamp() ELSE NULL END,
             available_at = clock_timestamp() + $5 * interval '1 millisecond'
           WHERE id = $1 AND lease_id = $2`,
          [job.id, leaseId, code, shouldQuarantine, retryDelayMs(job.attempts)],
        )

        if (failure.rowCount === 0) {
          return { kind: 'leaseLost', id: job.id } as const
        }

        return {
          kind: shouldQuarantine ? 'quarantined' : 'retryScheduled',
          id: job.id,
        } as const
      }

      const result = await pool.query(
        `UPDATE ${table} SET published_at = clock_timestamp(), lease_id = NULL, lease_until = NULL, last_error = NULL
         WHERE id = $1 AND lease_id = $2`,
        [job.id, leaseId],
      )

      return {
        kind: result.rowCount === 1 ? 'published' : 'leaseLost',
        id: job.id,
      } as const
    },
    async replay(id: string) {
      const result = await pool.query(
        `UPDATE ${table} SET published_at = NULL, quarantined_at = NULL, last_error = NULL,
           attempts = 0, available_at = clock_timestamp()
         WHERE id = $1 AND (published_at IS NOT NULL OR quarantined_at IS NOT NULL)`,
        [id],
      )

      return result.rowCount === 1
    },
  }
}
