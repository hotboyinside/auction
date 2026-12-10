import { createHash } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { withTransaction } from './transaction.js'

export type JsonValue =
  | null
  | boolean
  | string
  | number
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue }

type CommandIdentity = {
  // Доверенный ID актора и стабильное имя операции, заданные сервером.
  actorId: string
  operation: string
  targetId: string | null
  key: string
}

type Command = CommandIdentity & {
  body: JsonValue
  legacyBody?: JsonValue
  authorize: (client: PoolClient) => Promise<void>
  execute: (client: PoolClient) => Promise<string>
}

export type CommandOutcome =
  { kind: 'executed' | 'replayed'; resultRef: string } | { kind: 'keyReused' }

function canonicalJson(value: JsonValue): string {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError('Command body must contain only finite numbers')
  }

  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }

  if (Array.isArray(value)) {
    return (
      '[' +
      Array.from(value, (item) => canonicalJson(item ?? null)).join(',') +
      ']'
    )
  }

  const properties = Object.entries(value).sort(([left], [right]) => {
    if (left === right) {
      return 0
    }

    return left < right ? -1 : 1
  })

  return (
    '{' +
    properties
      .map(([key, item]) => JSON.stringify(key) + ':' + canonicalJson(item))
      .join(',') +
    '}'
  )
}

function digestBody(body: JsonValue) {
  return createHash('sha256').update(canonicalJson(body)).digest('hex')
}

export function createIdempotentCommands(
  pool: Pick<Pool, 'connect'>,
  schema: 'auctions' | 'deals',
) {
  const table =
    schema === 'auctions'
      ? 'auctions.idempotent_commands'
      : 'deals.idempotent_commands'

  return {
    async run(command: Command): Promise<CommandOutcome> {
      if (command.targetId === '') {
        throw new TypeError('Command target ID must be non-empty or null')
      }

      const bodyDigest = digestBody(command.body)

      const identity = [
        command.actorId,
        command.operation,
        command.targetId ?? '',
        command.key,
      ]

      return withTransaction(
        pool,
        async (client) => {
          // Отдельное чтение после блокировки видит коммит предыдущей команды.
          await client.query(
            `SELECT pg_advisory_xact_lock(hashtextextended(
             jsonb_build_array('idempotent-command'::text, $1::text, $2::text, $3::text, $4::uuid)::text,
             0
           ))`,
            identity,
          )
          await command.authorize(client)

          const {
            rows: [previous],
          } = await client.query<{
            bodyDigest: string
            resultRef: string
          }>(
            `SELECT body_digest AS "bodyDigest", result_ref AS "resultRef" FROM ${table}
             WHERE actor_id = $1 AND operation = $2 AND target_id = $3 AND request_key = $4`,
            identity,
          )

          if (previous) {
            if (
              previous.bodyDigest !== bodyDigest &&
              (command.legacyBody === undefined ||
                previous.bodyDigest !== digestBody(command.legacyBody))
            ) {
              return { kind: 'keyReused' }
            }

            return { kind: 'replayed', resultRef: previous.resultRef }
          }

          // Для новой команды execute проверяет If-Match и пишет бизнес-результат.
          const resultRef = await command.execute(client)
          await client.query(
            `INSERT INTO ${table} (actor_id, operation, target_id, request_key, body_digest, result_ref)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [...identity, bodyDigest, resultRef],
          )

          return { kind: 'executed', resultRef }
        },
        { requiresReadCommitted: true },
      )
    },
  }
}
