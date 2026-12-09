import type { Pool, PoolClient } from 'pg'

export async function withTransaction<T>(
  pool: Pick<Pool, 'connect'>,
  operation: (client: PoolClient) => Promise<T>,
  { requiresReadCommitted = false }: { requiresReadCommitted?: boolean } = {},
) {
  const client = await pool.connect()
  let rollbackFailed = false

  try {
    await client.query(
      requiresReadCommitted ? 'BEGIN ISOLATION LEVEL READ COMMITTED' : 'BEGIN',
    )
    const result = await operation(client)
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
}

export async function databaseTime(client: PoolClient) {
  const {
    rows: [clock],
  } = await client.query<{ now: Date }>('SELECT clock_timestamp() AS now')

  if (!clock) {
    throw new Error('PostgreSQL did not return its current time')
  }

  return clock.now
}
