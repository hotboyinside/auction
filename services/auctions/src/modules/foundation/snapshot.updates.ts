import { setTimeout as delay } from 'node:timers/promises'
import { Client } from 'pg'
import { postgresTimeouts, snapshotTiming } from '../../constants/timing.js'

export async function listenForSnapshotUpdates(connectionString: string) {
  const listeners = new Set<{
    update: (id: string) => void
    close: () => void
  }>()

  const stop = new AbortController()
  let client: Client | undefined
  let recovery: Promise<void> | undefined
  let available = false

  function closeStreams() {
    available = false

    for (const listener of listeners) {
      listener.close()
    }

    listeners.clear()
  }

  async function reconnect(connection: Client) {
    await closeClient(connection)
    let retryMs: number = snapshotTiming.listenerInitialRetryMs

    while (!stop.signal.aborted) {
      try {
        await delay(retryMs, undefined, { signal: stop.signal })
        await connect()

        return
      } catch {
        retryMs = Math.min(
          retryMs * snapshotTiming.listenerRetryBackoffMultiplier,
          snapshotTiming.listenerMaxRetryMs,
        )
      }
    }
  }

  async function closeClient(connection = client) {
    if (connection && client === connection) {
      client = undefined
      await connection.end()
    }
  }

  async function connect() {
    const connection = new Client({
      connectionString,
      connectionTimeoutMillis: postgresTimeouts.connectionMs,
      query_timeout: postgresTimeouts.queryMs,
    })

    client = connection
    let disconnected = false

    function onDisconnect() {
      disconnected = true

      if (client === connection && available && !stop.signal.aborted) {
        closeStreams()
        recovery = reconnect(connection)
      }
    }

    connection.on('error', onDisconnect)
    connection.on('end', onDisconnect)
    connection.on('notification', ({ channel, payload }) => {
      if (
        client !== connection ||
        !available ||
        channel !== 'foundation_auction' ||
        !payload
      ) {
        return
      }

      for (const listener of listeners) {
        listener.update(payload)
      }
    })

    try {
      await connection.connect()
      stop.signal.throwIfAborted()
      await connection.query('LISTEN foundation_auction')
      stop.signal.throwIfAborted()

      if (disconnected) {
        throw new Error('PostgreSQL snapshot listener disconnected')
      }

      available = true
    } catch (error) {
      await closeClient(connection)
      throw error
    }
  }

  await connect()

  return {
    subscribe(listener: { update: (id: string) => void; close: () => void }) {
      if (!available) {
        return undefined
      }

      listeners.add(listener)

      return () => listeners.delete(listener)
    },
    async close() {
      stop.abort()
      closeStreams()
      await recovery
      await closeClient()
    },
  }
}

export type SnapshotUpdates = Awaited<
  ReturnType<typeof listenForSnapshotUpdates>
>
