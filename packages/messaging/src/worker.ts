import { setTimeout as delay } from 'node:timers/promises'
import { connect, type ChannelModel } from 'amqplib'

const reconnectDelayMs = 1_000
const connectionTimeoutMs = 5_000

export async function runRabbitWorker(
  url: string,
  signal: AbortSignal,
  onFailure: () => void,
  run: (
    connection: ChannelModel,
    signal: AbortSignal,
    reconnect: () => void,
  ) => Promise<void>,
) {
  while (!signal.aborted) {
    let connection: ChannelModel | undefined
    const session = new AbortController()
    const reconnect = () => session.abort()
    const sessionSignal = AbortSignal.any([signal, session.signal])

    try {
      connection = await connect(url, { timeout: connectionTimeoutMs })
      connection.on('error', reconnect)
      connection.once('close', reconnect)

      if (!sessionSignal.aborted) {
        await run(connection, sessionSignal, reconnect)
      }
    } catch {
      if (!signal.aborted) {
        onFailure()
      }
    } finally {
      reconnect()
      await connection?.close().catch(() => undefined)
    }

    await delay(reconnectDelayMs, undefined, { signal }).catch(() => undefined)
  }
}
