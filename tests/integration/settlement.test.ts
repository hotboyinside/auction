import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import type { components } from '../../packages/api-client/src/types.js'
import {
  rabbitEventTypes,
  rabbitExchanges,
  readEventEnvelope,
} from '../../packages/event-contracts/src/index.js'
import { bidder, bidPath, bidResponse, submitBid } from '../bid-fixture.js'
import { approve, publish, read } from '../catalog-fixture.js'
import { runFixtureSql } from '../fixture.js'
import { write } from '../listing-fixture.js'
import { duringLotLockWait, withdrawDuringStart } from '../seller-fixture.js'
import {
  endNow,
  startNow,
  startNowSql,
  waitForAuction,
} from '../settlement-fixture.js'
import { isStorageEnabled } from '../storage-fixture.js'

type Schemas = components['schemas']
const withStorage = { skip: !isStorageEnabled, timeout: 60_000 }

function expectIdleWorker(auctionId: string) {
  // Отдельный процесс с теми же правами, что у обычного фонового обработчика.
  const result = execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      '-w',
      '/workspace/services/auctions',
      'auctions',
      'node',
      '--input-type=module',
      '-e',
      `import { Pool } from 'pg'
     import { runSettlement } from './dist/modules/live/settlement/settlement.service.js'
     const pool = new Pool({ connectionString: process.env.AUCTIONS_DATABASE_URL })
     try {
       console.log(await runSettlement(pool, process.argv[1]))
     } finally {
       await pool.end()
     }`,
      auctionId,
    ],
    { encoding: 'utf8', timeout: 5_000 },
  )

  assert.equal(result.trim(), 'false')
}

async function waitForSchedule(auctionId: string, activeLotId: string | null) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const job = runFixtureSql(
      `SELECT j.lot_id, j.due_at = l.ends_at
       FROM auctions.settlement_jobs j LEFT JOIN auctions.lots l ON l.id = j.lot_id
       WHERE j.auction_id = :'id';`,
      'id',
      auctionId,
    )

    if (job === (activeLotId ? activeLotId + '|t' : '')) {
      return
    }

    await delay(80)
  }

  assert.fail('Schedule did not converge for auction ' + auctionId)
}

async function replayTerminalJob(
  auctionId: string,
  path: string,
  before: Schemas['AuctionSnapshot'],
) {
  // Первичный ключ гарантирует, что исходное задание уже удалено.
  const inserted = runFixtureSql(
    `INSERT INTO auctions.settlement_jobs (auction_id, due_at)
     VALUES (:'id', now()) RETURNING auction_id;`,
    'id',
    auctionId,
  )

  assert.equal(inserted, auctionId)
  await waitForSchedule(auctionId, null)
  const after = await read<Schemas['AuctionSnapshot']>(path + '/snapshot')
  assert.equal(after.status, before.status)
  assert.equal(after.auctionVersion, before.auctionVersion)
  assert.equal(after.activeLot, null)
  assert.deepEqual(after.lastSettledLot, before.lastSettledLot)
}

function settlementCounts(auctionId: string) {
  const counts = runFixtureSql(
    `SELECT jsonb_build_object(
       'outcomes', (SELECT count(*) FROM auctions.lot_outcomes o
                    JOIN auctions.lots l ON l.id = o.lot_id WHERE l.auction_id = :'id'),
       'victories', (SELECT count(*) FROM auctions.message_outbox
                     WHERE envelope->>'type' = '${rabbitEventTypes.lotWon}'
                       AND envelope->'payload'->>'auctionId' = :'id')
     );`,
    'id',
    auctionId,
  )

  return JSON.parse(counts)
}

test(
  'the queue skips withdrawals, respects extensions and settles once across workers',
  withStorage,
  async () => {
    const first = await approve()
    const second = await approve(first)
    const third = await approve(first)
    const { auctionId, path } = await publish(first.editor, [
      first.selected,
      second.selected,
      third.selected,
    ])

    const {
      data: [one, removed, last],
    } = await read<Schemas['LotSummaryPage']>(path + '/lots')

    assert.ok(one && removed && last)
    const withdrawal = await write(
      '/api/v1/editor/lots/' + removed.id + '/withdrawals',
      'POST',
      first.editor,
      {
        expectedLotVersion: 1,
        reason: 'Лот недоступен',
      },
    )

    assert.equal(withdrawal.status, 201)
    await withdrawal.body?.cancel()
    expectIdleWorker(auctionId)
    const before = await read<Schemas['AuctionSnapshot']>(path + '/snapshot')
    assert.equal(before.status, 'scheduled')
    startNow(auctionId)
    const live = await waitForAuction(path, 'live')
    assert.equal(live.auctionVersion, before.auctionVersion + 1)
    assert.equal(live.activeLot?.lotId, one.id)
    const lotPath = '/api/v1/lots/' + one.id
    const { session, quote } = await bidder(lotPath)

    // Сокращаем только время до закрытия, затем даём реальной ставке продлить его.
    runFixtureSql(
      `WITH changed AS (
         UPDATE auctions.lots SET ends_at = now() + interval '12 seconds'
         WHERE id = :'id' RETURNING ends_at
       ) UPDATE auctions.settlement_jobs SET due_at = changed.ends_at FROM changed WHERE lot_id = :'id';`,
      'id',
      one.id,
    )
    const url = bidPath(lotPath)
    const intent = {
      amountMinor: one.startPriceMinor,
      deliveryQuoteId: quote.id,
    }

    const accepted = await bidResponse(await submitBid(url, session, intent))
    assert.equal(accepted.decision.outcome, 'accepted')
    assert.equal(
      accepted.current.endsAt,
      new Date(Date.parse(accepted.decision.decidedAt) + 20_000).toISOString(),
    )
    runFixtureSql(
      "UPDATE auctions.settlement_jobs SET due_at = now() WHERE lot_id = :'id';",
      'id',
      one.id,
    )

    await waitForSchedule(auctionId, one.id)
    const extended = await read<Schemas['AuctionSnapshot']>(path + '/snapshot')
    assert.deepEqual(extended.activeLot, accepted.current)
    assert.equal(extended.auctionVersion, live.auctionVersion + 1)

    // Первый worker ждёт строку следующего лота. Второй не должен повторять закрытие.
    await duringLotLockWait(
      last.id,
      () => endNow(one.id),
      () => expectIdleWorker(auctionId),
    )
    const next = await waitForAuction(path, 'live', last.id)
    assert.equal(next.auctionVersion, extended.auctionVersion + 1)
    assert.equal(next.activeLot?.lotId, last.id)
    assert.equal(next.lastSettledLot?.lotId, one.id)
    assert.equal(next.lastSettledLot?.outcome?.status, 'sold')
    assert.equal(
      next.lastSettledLot.outcome.finalPriceMinor,
      one.startPriceMinor,
    )
    const replay = await bidResponse(await submitBid(url, session, intent), 200)
    assert.deepEqual(replay.decision, accepted.decision)
    assert.deepEqual(replay.current, next.lastSettledLot)
    // Старое задание пришло, когда уже открыт следующий лот.
    const queued = runFixtureSql(
      `UPDATE auctions.settlement_jobs SET lot_id = :'id', due_at = now()
       WHERE auction_id = (SELECT auction_id FROM auctions.lots WHERE id = :'id')
       RETURNING lot_id;`,
      'id',
      one.id,
    )

    assert.equal(queued, one.id)
    await waitForSchedule(auctionId, last.id)
    const refreshed = await read<Schemas['AuctionSnapshot']>(path + '/snapshot')
    assert.equal(refreshed.auctionVersion, next.auctionVersion)
    assert.deepEqual(refreshed.activeLot, next.activeLot)
    assert.deepEqual(refreshed.lastSettledLot, next.lastSettledLot)
    assert.deepEqual(settlementCounts(auctionId), { outcomes: 1, victories: 1 })

    endNow(last.id)
    const done = await waitForAuction(path, 'completed')
    assert.equal(done.auctionVersion, next.auctionVersion + 1)
    assert.equal(done.activeLot, null)
    assert.equal(done.lastSettledLot?.outcome?.status, 'unsold')
    await replayTerminalJob(auctionId, path, done)

    const sold = await read<Schemas['Lot']>(lotPath)
    assert.deepEqual(sold.live, next.lastSettledLot)
    const queue = await read<Schemas['LotSummaryPage']>(path + '/lots')
    assert.deepEqual(
      queue.data.map((lot) => lot.status),
      ['sold', 'cancelled', 'unsold'],
    )

    for (const lot of [removed, last]) {
      const personal = await read<Schemas['Participation']>(
        '/api/v1/lots/' + lot.id + '/participation',
        session,
      )

      assert.equal(
        personal.myStatus,
        lot.id === removed.id ? 'cancelled' : 'unsold',
      )
      assert.equal(personal.orderAvailability, 'none')
      assert.equal(personal.orderId, null)
      assert.equal(personal.latestBidRequestId, null)
      assert.equal(personal.lockedDelivery, null)
    }

    const result = runFixtureSql(
      `SELECT jsonb_build_object(
         'id', o.id, 'winner', o.winner_id, 'exchange', m.exchange, 'event', m.envelope)
       FROM auctions.lot_outcomes o JOIN auctions.message_outbox m ON m.id = o.id
       WHERE o.lot_id = :'id';`,
      'id',
      one.id,
    )

    const { id, winner, exchange, event } = JSON.parse(result)
    assert.equal(winner, session.userId)
    assert.equal(exchange, rabbitExchanges.orders)
    const envelope = readEventEnvelope(event)
    assert.ok(envelope)
    assert.equal(envelope.id, id)
    assert.equal(envelope.type, rabbitEventTypes.lotWon)
    assert.equal(envelope.occurredAt, sold.live.outcome?.finalizedAt)
    assert.equal(envelope.payload.outcomeId, id)
    assert.equal(envelope.payload.buyerId, session.userId)
    assert.equal(envelope.payload.deliveryQuoteId, quote.id)
    assert.deepEqual(envelope.payload.deliveryPoint, quote.pickupPoint)
    assert.equal(
      envelope.payload.totalMinor,
      one.startPriceMinor + quote.priceMinor,
    )
    assert.ok(!JSON.stringify([sold, next, done]).includes(session.userId))
    assert.deepEqual(settlementCounts(auctionId), { outcomes: 2, victories: 1 })
  },
)

test(
  'withdrawing the last lot at startup cancels the auction even after replay',
  withStorage,
  async () => {
    const { editor, selected } = await approve()
    const { auctionId, path } = await publish(editor, [selected])
    const {
      data: [lot],
    } = await read<Schemas['LotSummaryPage']>(path + '/lots')

    assert.ok(lot)
    const response = await withdrawDuringStart(
      auctionId,
      () =>
        write(
          '/api/v1/editor/lots/' + lot.id + '/withdrawals',
          'POST',
          editor,
          {
            expectedLotVersion: 1,
            reason: 'Снят перед стартом',
          },
        ),
      startNowSql,
    )

    assert.equal(response.status, 201)
    await response.body?.cancel()
    const cancelled = await read<Schemas['AuctionSnapshot']>(path + '/snapshot')
    assert.equal(cancelled.status, 'cancelled')
    assert.equal(cancelled.activeLot, null)
    assert.equal(cancelled.lastSettledLot?.outcome?.status, 'cancelled')
    await replayTerminalJob(auctionId, path, cancelled)
    assert.deepEqual(settlementCounts(auctionId), { outcomes: 0, victories: 0 })
  },
)
