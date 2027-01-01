import type { Pool, PoolClient } from 'pg'
import {
  auctionStatuses,
  type AuctionStatus,
} from '@auction/api-client/auction-statuses'
import { lotStatuses } from '@auction/api-client/lot-statuses'
import type { AuctionDraftInput } from '../../auctions/auctions.schemas.js'
import { settlementTiming } from '../../../constants/timing.js'

export type Job = {
  auctionId: string
  lotId: string | null
  status: AuctionStatus
  startsAt: Date
  rules: AuctionDraftInput['rules']
}

export async function claimJob(client: PoolClient, auctionId?: string) {
  // Общая точка сериализации со ставкой и снятием. Занятый аукцион
  // пропускаем, чтобы одна длинная транзакция не задерживала остальные.
  const {
    rows: [candidate],
  } = await client.query<{ id: string }>(
    `SELECT a.id FROM auctions.settlement_jobs j
     JOIN auctions.auction_events a ON a.id = j.auction_id
     WHERE j.due_at <= statement_timestamp() AND a.status <> $1
       AND ($2::uuid IS NULL OR a.id = $2)
     ORDER BY j.due_at, j.auction_id LIMIT 1 FOR NO KEY UPDATE OF a SKIP LOCKED`,
    [auctionStatuses.paused, auctionId ?? null],
  )

  if (!candidate) {
    return
  }

  // После получения блокировки перечитываем задание на свежем снимке.
  const { rows } = await client.query<Job>(
    `SELECT j.auction_id AS "auctionId", j.lot_id AS "lotId", a.status,
            (a.details ->> 'startsAt')::timestamptz AS "startsAt", a.details -> 'rules' AS rules
     FROM auctions.settlement_jobs j JOIN auctions.auction_events a ON a.id = j.auction_id
     WHERE j.auction_id = $1 AND j.due_at <= statement_timestamp() AND a.status <> $2
     FOR NO KEY UPDATE OF j`,
    [candidate.id, auctionStatuses.paused],
  )

  return rows[0]
}

export async function scheduleJob(
  client: PoolClient,
  auctionId: string,
  lotId: string | null,
  dueAt: Date,
) {
  await client.query(
    'UPDATE auctions.settlement_jobs SET lot_id = $2, due_at = $3 WHERE auction_id = $1',
    [auctionId, lotId, dueAt],
  )
}

export async function discardJob(client: PoolClient, auctionId: string) {
  await client.query(
    'DELETE FROM auctions.settlement_jobs WHERE auction_id = $1',
    [auctionId],
  )
}

export async function deferFailedJob(pool: Pool, job: Job) {
  // После отката даём пройти другим аукционам. За это время другой
  // исполнитель мог уже заменить задание или завершить аукцион.
  await pool.query(
    `UPDATE auctions.settlement_jobs
     SET due_at = statement_timestamp() + $3 * interval '1 millisecond'
     WHERE auction_id = $1 AND lot_id IS NOT DISTINCT FROM $2::uuid
       AND due_at <= statement_timestamp()`,
    [job.auctionId, job.lotId, settlementTiming.retryDelayMs],
  )
}

export async function lockActiveLot(client: PoolClient, auctionId: string) {
  const { rows } = await client.query<{
    id: string
    leaderId: string | null
    priceMinor: number | null
    endsAt: Date
    sellerId: string
    sellerAccountId: string
    title: string
    contents: string
  }>(
    `SELECT l.id, l.leader_id AS "leaderId", to_jsonb(l.current_price_minor) AS "priceMinor",
            l.ends_at AS "endsAt", l.seller_id AS "sellerId", s.account_id AS "sellerAccountId",
            l.details ->> 'title' AS title, l.details ->> 'contents' AS contents
     FROM auctions.lots l JOIN auctions.seller_profiles s ON s.id = l.seller_id
     WHERE l.auction_id = $1 AND l.status = $2 FOR NO KEY UPDATE OF l`,
    [auctionId, lotStatuses.open],
  )

  return rows[0]
}

export async function findWinningBid(client: PoolClient, lotId: string) {
  // Каждая принятая ставка увеличивает и версию, и цену.
  const { rows } = await client.query<{
    buyerId: string
    amountMinor: number
    deliveryQuoteId: string
  }>(
    `SELECT buyer_id AS "buyerId", to_jsonb(amount_minor) AS "amountMinor",
            delivery_quote_id AS "deliveryQuoteId"
     FROM auctions.bid_requests WHERE lot_id = $1 AND rejection_code IS NULL
     ORDER BY lot_version DESC LIMIT 1`,
    [lotId],
  )

  return rows[0]
}

export async function finalizeLot(
  client: PoolClient,
  lotId: string,
  finalizedAt: Date,
  deliveryQuoteId: string | null,
) {
  const {
    rows: [outcome],
  } = await client.query<{ id: string }>(
    `WITH closed AS (
       UPDATE auctions.lots SET status = $2, finalized_at = $3, version = version + 1
       WHERE id = $1 AND status = $4
       RETURNING id, status, finalized_at, leader_id, current_price_minor
     )
     INSERT INTO auctions.lot_outcomes
       (lot_id, status, finalized_at, winner_id, final_price_minor, delivery_quote_id)
     SELECT id, status, finalized_at, leader_id, current_price_minor, $5 FROM closed
     RETURNING id`,
    [
      lotId,
      deliveryQuoteId ? lotStatuses.sold : lotStatuses.unsold,
      finalizedAt,
      lotStatuses.open,
      deliveryQuoteId,
    ],
  )

  if (!outcome) {
    throw new Error('Failed to finalize the open lot')
  }

  return outcome.id
}

export async function openNextLot(client: PoolClient, job: Job) {
  const {
    rows: [next],
  } = await client.query<{ id: string }>(
    `SELECT id FROM auctions.lots WHERE auction_id = $1 AND status = $2
     ORDER BY position LIMIT 1 FOR NO KEY UPDATE`,
    [job.auctionId, lotStatuses.scheduled],
  )

  if (!next) {
    return
  }

  const {
    rows: [opened],
  } = await client.query<{ endsAt: Date }>(
    `WITH opening AS (SELECT date_trunc('milliseconds', clock_timestamp()) AS at)
     UPDATE auctions.lots SET status = $2, opened_at = opening.at, version = version + 1,
       ends_at = opening.at + make_interval(secs => $3),
       hard_ends_at = opening.at + make_interval(secs => $4)
     FROM opening WHERE id = $1 RETURNING ends_at AS "endsAt"`,
    [
      next.id,
      lotStatuses.open,
      job.rules.initialDurationSeconds,
      job.rules.maximumDurationSeconds,
    ],
  )

  if (!opened) {
    throw new Error('Failed to open the next lot')
  }

  await scheduleJob(client, job.auctionId, next.id, opened.endsAt)

  return next.id
}

export async function advanceAuction(
  client: PoolClient,
  auctionId: string,
  status: AuctionStatus,
) {
  await client.query(
    `UPDATE auctions.auction_events SET status = $2, public_version = public_version + 1
     WHERE id = $1`,
    [auctionId, status],
  )
}
