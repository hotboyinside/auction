import type { EventEnvelope } from '@auction/event-contracts'
import { withTransaction } from '@auction/postgres'
import type { Pool, PoolClient } from 'pg'
import {
  deliverySettings,
  retryDelayMs,
  type MessagingSchema,
} from './settings.js'

type InboxHandler = {
  consumer: string
  accepts: (event: EventEnvelope) => boolean
  apply: (client: PoolClient, event: EventEnvelope) => Promise<void>
}

type InboxRow = {
  envelope: EventEnvelope
  attempts: number
  isReady: boolean
  isProcessed: boolean
  isQuarantined: boolean
}

export function createInbox(
  pool: Pick<Pool, 'connect' | 'query'>,
  schema: MessagingSchema,
  handler: InboxHandler,
) {
  const table =
    schema === 'auctions' ? 'auctions.message_inbox' : 'deals.message_inbox'

  const columns = `envelope, attempts, available_at <= clock_timestamp() AS "isReady",
    processed_at IS NOT NULL AS "isProcessed", quarantined_at IS NOT NULL AS "isQuarantined"`

  async function apply(client: PoolClient, row: InboxRow) {
    const { envelope, attempts } = row
    const identity = [handler.consumer, envelope.id]
    await client.query('SAVEPOINT message_effect')

    try {
      await handler.apply(client, envelope)
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT message_effect')
      const nextAttempt = attempts + 1
      const shouldQuarantine = nextAttempt >= deliverySettings.maxAttempts
      await client.query(
        `UPDATE ${table} SET attempts = $3, last_error = 'handler_failed',
          available_at = clock_timestamp() + $4 * interval '1 millisecond',
          quarantined_at = CASE WHEN $5 THEN clock_timestamp() ELSE NULL END
          WHERE consumer = $1 AND id = $2`,
        [...identity, nextAttempt, retryDelayMs(nextAttempt), shouldQuarantine],
      )

      return shouldQuarantine ? 'quarantined' : 'retryScheduled'
    }

    await client.query(
      `UPDATE ${table} SET processed_at = clock_timestamp(), attempts = attempts + 1, last_error = NULL
         WHERE consumer = $1 AND id = $2`,
      identity,
    )

    return 'processed'
  }

  return {
    async receive(event: EventEnvelope) {
      if (!handler.accepts(event)) {
        return 'unsupported'
      }

      return withTransaction(
        pool,
        async (client) => {
          const input = [handler.consumer, event.id, JSON.stringify(event)]
          await client.query(
            `INSERT INTO ${table} (consumer, id, envelope) VALUES ($1, $2, $3::jsonb)
           ON CONFLICT (consumer, id) DO NOTHING`,
            input,
          )

          const {
            rows: [row],
          } = await client.query<InboxRow & { hasSameEnvelope: boolean }>(
            `SELECT ${columns}, envelope = $3::jsonb AS "hasSameEnvelope" FROM ${table}
             WHERE consumer = $1 AND id = $2 FOR NO KEY UPDATE`,
            input,
          )

          if (!row) {
            throw new Error('Inbox message is missing after insert')
          }

          if (!row.hasSameEnvelope) {
            return 'idConflict'
          }

          if (row.isProcessed || row.isQuarantined || !row.isReady) {
            return 'duplicate'
          }

          return apply(client, row)
        },
        { requiresReadCommitted: true },
      )
    },
    async retryNext() {
      return withTransaction(pool, async (client) => {
        const {
          rows: [row],
        } = await client.query<InboxRow>(
          `SELECT ${columns} FROM ${table}
           WHERE consumer = $1 AND processed_at IS NULL AND quarantined_at IS NULL
             AND available_at <= clock_timestamp()
           ORDER BY available_at, id LIMIT 1 FOR NO KEY UPDATE SKIP LOCKED`,
          [handler.consumer],
        )

        if (!row) {
          return 'idle'
        }

        if (!handler.accepts(row.envelope)) {
          await client.query(
            `UPDATE ${table} SET quarantined_at = clock_timestamp(), last_error = 'unsupported'
               WHERE consumer = $1 AND id = $2`,
            [handler.consumer, row.envelope.id],
          )

          return 'quarantined'
        }

        return apply(client, row)
      })
    },
    async replay(id: string) {
      const result = await pool.query(
        `UPDATE ${table} SET quarantined_at = NULL, last_error = NULL, attempts = 0,
          available_at = clock_timestamp()
         WHERE consumer = $1 AND id = $2 AND processed_at IS NULL AND quarantined_at IS NOT NULL`,
        [handler.consumer, id],
      )

      return result.rowCount === 1
    },
  }
}

export type Inbox = ReturnType<typeof createInbox>
