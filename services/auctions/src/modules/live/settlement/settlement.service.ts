import { auctionStatuses } from '@auction/api-client/auction-statuses'
import { createOutbox } from '@auction/messaging'
import { databaseTime, withTransaction } from '@auction/postgres'
import type { Pool, PoolClient } from 'pg'
import { victoryMessage } from '../../../outbox/victory.js'
import { findQuote } from '../../delivery/delivery.repository.js'
import {
  advanceAuction,
  claimJob,
  deferFailedJob,
  discardJob,
  finalizeLot,
  findWinningBid,
  lockActiveLot,
  openNextLot,
  scheduleJob,
  type Job,
} from './settlement.repository.js'

export class SettlementError extends Error {
  constructor(
    readonly auctionId: string,
    readonly lotId: string | null,
    cause: unknown,
    readonly deferError?: unknown,
  ) {
    super('Failed to process the auction schedule', { cause })
  }
}

async function closeLot(pool: Pool, client: PoolClient, job: Job) {
  const lot = await lockActiveLot(client, job.auctionId)

  if (!lot) {
    throw new Error('Missing open lot for the live auction')
  }

  // Дедлайн мог измениться, пока в очереди оставалось старое задание.
  const finalizedAt = await databaseTime(client)

  if (lot.id !== job.lotId || finalizedAt < lot.endsAt) {
    await scheduleJob(client, job.auctionId, lot.id, lot.endsAt)

    return false
  }

  const bid = await findWinningBid(client, lot.id)

  if (
    (bid?.buyerId ?? null) !== lot.leaderId ||
    (bid?.amountMinor ?? null) !== lot.priceMinor
  ) {
    throw new Error('Lot leader does not match the accepted bids')
  }

  if (!bid) {
    await finalizeLot(client, lot.id, finalizedAt, null)

    return true
  }

  const quote = await findQuote(client, bid.buyerId, lot.id, null)

  if (!quote || quote.id !== bid.deliveryQuoteId) {
    throw new Error('Missing locked delivery for the winning bid')
  }

  const outcomeId = await finalizeLot(client, lot.id, finalizedAt, quote.id)
  const message = victoryMessage({
    outcomeId,
    finalizedAt,
    auctionId: job.auctionId,
    lotId: lot.id,
    title: lot.title,
    contents: lot.contents,
    sellerId: lot.sellerId,
    sellerAccountId: lot.sellerAccountId,
    buyerId: bid.buyerId,
    lotPriceMinor: bid.amountMinor,
    quote,
  })

  await createOutbox(pool, 'auctions').enqueue(client, message)

  return true
}

async function processJob(pool: Pool, client: PoolClient, job: Job) {
  if (job.status === auctionStatuses.scheduled) {
    if (job.lotId !== null || job.startsAt > (await databaseTime(client))) {
      await scheduleJob(client, job.auctionId, null, job.startsAt)

      return
    }
  } else if (job.status === auctionStatuses.live) {
    const hasClosed = await closeLot(pool, client, job)

    if (!hasClosed) {
      return
    }
  } else {
    await discardJob(client, job.auctionId)

    return
  }

  const nextId = await openNextLot(client, job)
  let status: Job['status'] = auctionStatuses.live

  if (!nextId) {
    status =
      job.status === auctionStatuses.scheduled
        ? auctionStatuses.cancelled
        : auctionStatuses.completed
  }

  // Переход на следующий лот виден подписчикам одним согласованным снимком.
  await advanceAuction(client, job.auctionId, status)
}

export async function runSettlement(pool: Pool, auctionId?: string) {
  let job: Job | undefined

  try {
    return await withTransaction(
      pool,
      async (client) => {
        job = await claimJob(client, auctionId)

        if (!job) {
          return false
        }

        await processJob(pool, client, job)

        return true
      },
      { requiresReadCommitted: true },
    )
  } catch (error) {
    if (!job) {
      throw error
    }

    try {
      await deferFailedJob(pool, job)
    } catch (deferError) {
      throw new SettlementError(job.auctionId, job.lotId, error, deferError)
    }

    throw new SettlementError(job.auctionId, job.lotId, error)
  }
}
