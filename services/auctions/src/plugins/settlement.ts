import { setTimeout as delay } from 'node:timers/promises'
import type { FastifyPluginAsync } from 'fastify'
import { settlementTiming } from '../constants/timing.js'
import {
  runSettlement,
  SettlementError,
} from '../modules/live/settlement/settlement.service.js'
import { getPostgresPool } from './postgres.js'

function errorType(error: unknown) {
  return error instanceof Error ? error.constructor.name : 'unknown'
}

export const settlement: FastifyPluginAsync = async (app) => {
  const pool = getPostgresPool(app)
  const stop = new AbortController()
  let worker: Promise<void> | undefined

  async function processDueAuctions() {
    while (!stop.signal.aborted) {
      try {
        if (await runSettlement(pool)) {
          continue
        }
      } catch (error) {
        const failure = error instanceof SettlementError ? error : undefined
        const cause = failure?.cause ?? error

        app.log.warn(
          {
            auctionId: failure?.auctionId,
            lotId: failure?.lotId,
            errorType: errorType(cause),
            deferErrorType:
              failure?.deferError === undefined
                ? undefined
                : errorType(failure.deferError),
          },
          'Auction settlement will be retried',
        )
      }

      await delay(settlementTiming.idlePollMs, undefined, {
        signal: stop.signal,
      }).catch(() => undefined)
    }
  }

  app.addHook('onListen', async () => {
    worker = processDueAuctions()
  })

  app.addHook('preClose', async () => {
    stop.abort()
    await worker
  })
}
