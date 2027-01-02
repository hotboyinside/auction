import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import type { components } from '../../packages/api-client/src/types.js'
import {
  bidder,
  bidPath,
  bidResponse,
  openLot,
  publishedLot,
  submitBid,
} from '../bid-fixture.js'
import { read } from '../catalog-fixture.js'
import { runFixtureSql } from '../fixture.js'
import { get, problem } from '../listing-fixture.js'
import {
  bidDuringPointDeactivation,
  bidWhileSelectionIsLocked,
  raceOnAuction,
  sellerCityId,
  whileAuctionIsLocked,
  whilePickupPointIsLocked,
} from '../seller-fixture.js'
import { endNow, waitForAuction } from '../settlement-fixture.js'
import { isStorageEnabled } from '../storage-fixture.js'

type Schemas = components['schemas']
const withStorage = { skip: !isStorageEnabled, timeout: 60_000 }

// До RT-006 редактора имитирует владелец тестовой БД. Из котировки берём
// только пару (лот, покупатель). Ограничение не зависит от ID котировки.
function setBidRestriction(quoteId: string, action: 'block' | 'unblock') {
  const command =
    action === 'block'
      ? `INSERT INTO auctions.lot_bidder_restrictions (lot_id, buyer_id, editor_id, reason)
       VALUES (:'lot_id', :'buyer_id', :'editor_id', 'Проверка допуска')`
      : `DELETE FROM auctions.lot_bidder_restrictions
       WHERE lot_id = :'lot_id' AND buyer_id = :'buyer_id'`

  runFixtureSql(
    `BEGIN;
     SELECT q.lot_id, q.buyer_id, a.published_by AS editor_id
     FROM auctions.delivery_quotes q
     JOIN auctions.lots l ON l.id = q.lot_id
     JOIN auctions.auction_events a ON a.id = l.auction_id
     WHERE q.id = :'id' FOR NO KEY UPDATE OF a \\gset
     SELECT id FROM auctions.lots WHERE id = :'lot_id' FOR NO KEY UPDATE;
     ${command};
     COMMIT;`,
    'id',
    quoteId,
  )
}

for (const reason of [
  'BIDDER_BLOCKED',
  'DELIVERY_QUOTE_INVALID',
  'PRICE_CHANGED',
] as const) {
  test(
    `${reason} does not hold up the auction when the pickup point is being updated`,
    withStorage,
    async () => {
      const { lotId, lotPath, startPrice } = await publishedLot()
      const pointId = 'f' + randomUUID().slice(1)
      runFixtureSql(
        `INSERT INTO auctions.pickup_points (id, city_id, address)
       VALUES (:'id', '${sellerCityId}', 'Проверка допуска при обновлении ПВЗ');`,
        'id',
        pointId,
      )
      const first = await bidder(lotPath, pointId)
      const other = await bidder(lotPath)
      openLot(lotId)
      let nextPrice = startPrice

      if (reason === 'BIDDER_BLOCKED') {
        setBidRestriction(first.quote.id, 'block')
      } else if (reason === 'DELIVERY_QUOTE_INVALID') {
        runFixtureSql(
          `UPDATE auctions.delivery_quotes
            SET created_at = now() - interval '16 minutes', expires_at = now() - interval '1 minute'
          WHERE id = :'id';`,
          'id',
          first.quote.id,
        )
      } else {
        const leader = await bidder(lotPath)
        const initial = await bidResponse(
          await submitBid(bidPath(lotPath), leader.session, {
            amountMinor: startPrice,
            deliveryQuoteId: leader.quote.id,
          }),
        )

        assert.equal(initial.decision.outcome, 'accepted')
        assert.ok(initial.current.nextBidMinor !== null)
        nextPrice = initial.current.nextBidMinor
      }

      await whilePickupPointIsLocked(pointId, async () => {
        const send = async (buyer: typeof first, amountMinor: number) =>
          bidResponse(
            await submitBid(bidPath(lotPath), buyer.session, {
              amountMinor,
              deliveryQuoteId: buyer.quote.id,
            }),
          )

        // Просроченную котировку проверяем при ещё актуальной цене.
        const firstBid = send(first, startPrice)

        if (reason === 'DELIVERY_QUOTE_INVALID') {
          await firstBid
        }

        const [rejected, accepted] = await Promise.all([
          firstBid,
          send(other, nextPrice),
        ])

        assert.equal(rejected.decision.outcome, 'rejected')
        assert.equal(rejected.decision.reason, reason)
        assert.equal(accepted.decision.outcome, 'accepted')
        assert.equal(accepted.current.currentPriceMinor, nextPrice)
      })
    },
  )
}

test(
  'a restriction applies only to one buyer and lot, and unblocking preserves past decisions',
  withStorage,
  async () => {
    const first = await publishedLot()
    const second = await publishedLot()
    const buyer = await bidder(first.lotPath)
    const elsewhere = await bidder(
      second.lotPath,
      buyer.quote.pickupPoint.id,
      buyer.session,
    )

    const other = await bidder(first.lotPath)
    openLot(first.lotId)
    openLot(second.lotId)
    const participation = () =>
      read<Schemas['Participation']>(
        first.lotPath + '/participation',
        buyer.session,
      )

    setBidRestriction(buyer.quote.id, 'block')
    const url = bidPath(first.lotPath)
    const intent = {
      amountMinor: first.startPrice,
      deliveryQuoteId: buyer.quote.id,
    }

    const send = () => submitBid(url, buyer.session, intent)
    const blocked = await bidResponse(await send())
    assert.equal(blocked.decision.outcome, 'rejected')
    assert.equal(blocked.decision.reason, 'BIDDER_BLOCKED')
    assert.equal(blocked.current.currentPriceMinor, null)
    const restricted = await participation()
    assert.equal(restricted.myStatus, 'not_participating')
    assert.equal(restricted.latestBidRequestId, blocked.decision.id)
    assert.equal(restricted.lockedDelivery, null)
    assert.deepEqual(restricted.actions, [])

    const onSecond = await bidResponse(
      await submitBid(bidPath(second.lotPath), buyer.session, {
        amountMinor: second.startPrice,
        deliveryQuoteId: elsewhere.quote.id,
      }),
    )

    assert.equal(onSecond.decision.outcome, 'accepted')

    const competing = await bidResponse(
      await submitBid(bidPath(first.lotPath), other.session, {
        amountMinor: first.startPrice,
        deliveryQuoteId: other.quote.id,
      }),
    )

    assert.equal(competing.decision.outcome, 'accepted')
    const next = competing.current.nextBidMinor
    assert.ok(next !== null)
    setBidRestriction(buyer.quote.id, 'unblock')
    assert.ok((await participation()).actions.includes('bid'))
    const replay = await bidResponse(await send(), 200)
    assert.deepEqual(replay.decision, blocked.decision)
    assert.deepEqual(replay.current, competing.current)
    const allowed = await bidResponse(
      await submitBid(bidPath(first.lotPath), buyer.session, {
        ...intent,
        amountMinor: next,
      }),
    )

    assert.equal(allowed.decision.outcome, 'accepted')
  },
)

test(
  'equal concurrent bids, retry by the leader and private decisions after closing',
  withStorage,
  async () => {
    const { auctionId, lotId, lotPath, startPrice, path } = await publishedLot()
    const prepare = async () => {
      const { session, quote } = await bidder(lotPath)
      const url = bidPath(lotPath)
      const intent = { amountMinor: startPrice, deliveryQuoteId: quote.id }

      return {
        session,
        url,
        intent,
        send: () => submitBid(url, session, intent),
      }
    }

    const a = await prepare()
    const b = await prepare()
    openLot(lotId)
    const before = await read<Schemas['AuctionSnapshot']>(path + '/snapshot')
    assert.ok(before.activeLot)
    assert.equal(before.activeLot.nextBidMinor, startPrice)

    const [first, second] = await raceOnAuction(auctionId, a.send, b.send)
    const one = await bidResponse(first)
    const two = await bidResponse(second)
    const [leader, other, accepted, rejected] =
      one.decision.outcome === 'accepted'
        ? ([a, b, one, two] as const)
        : ([b, a, two, one] as const)

    assert.equal(accepted.decision.outcome, 'accepted')
    assert.equal(rejected.decision.outcome, 'rejected')
    assert.equal(rejected.decision.reason, 'PRICE_CHANGED')
    assert.deepEqual(rejected.current, accepted.current)
    assert.equal(accepted.current.lotVersion, before.activeLot.lotVersion + 1)
    assert.equal(accepted.current.currentPriceMinor, startPrice)
    assert.equal(accepted.current.endsAt, before.activeLot.endsAt)
    const after = await read<Schemas['AuctionSnapshot']>(path + '/snapshot')
    assert.equal(after.auctionVersion, before.auctionVersion + 1)
    assert.deepEqual(after.activeLot, accepted.current)
    assert.equal(
      runFixtureSql(
        "SELECT buyer_id FROM auctions.delivery_quotes WHERE lot_id = :'id' AND locked_at IS NOT NULL;",
        'id',
        lotId,
      ),
      leader.session.userId,
    )

    await problem(
      await get(leader.url, other.session),
      404,
      'BID_REQUEST_NOT_FOUND',
    )
    const amountMinor = startPrice + 10_000
    assert.equal(accepted.current.nextBidMinor, amountMinor)
    const raise = { ...leader.intent, amountMinor }
    await problem(
      await submitBid(leader.url, leader.session, other.intent),
      409,
      'BID_REQUEST_ID_REUSED',
    )

    // У зафиксированного ПВЗ истечение первоначальной котировки больше не влияет на ставку.
    const lockedAtDecision = runFixtureSql(
      `UPDATE auctions.delivery_quotes q
          SET expires_at = q.locked_at + interval '1 millisecond'
         FROM auctions.bid_requests b
        WHERE q.id = :'id' AND b.delivery_quote_id = q.id AND b.rejection_code IS NULL
        RETURNING q.locked_at = b.decided_at AND q.expires_at <= clock_timestamp();`,
      'id',
      leader.intent.deliveryQuoteId,
    )

    assert.equal(lockedAtDecision, 't')

    const again = bidPath(lotPath)
    const send = () => submitBid(again, leader.session, raise)
    const replies = await raceOnAuction(auctionId, send, send)
    const [replay, created] = [...replies].sort((x, y) => x.status - y.status)
    assert.ok(replay && created)
    const raised = await bidResponse(created)
    assert.equal(raised.decision.outcome, 'accepted')
    assert.deepEqual((await bidResponse(replay, 200)).decision, raised.decision)
    assert.equal(raised.current.lotVersion, accepted.current.lotVersion + 1)
    assert.equal(raised.current.currentPriceMinor, amountMinor)

    setBidRestriction(leader.intent.deliveryQuoteId, 'block')
    await whileAuctionIsLocked(auctionId, async () => {
      for (const [author, original] of [
        [leader, accepted],
        [other, rejected],
      ] as const) {
        const restored = await bidResponse(await author.send(), 200)
        assert.deepEqual(restored.decision, original.decision)
        assert.deepEqual(restored.current, raised.current)
      }

      await problem(
        await submitBid(leader.url, other.session, other.intent),
        404,
        'NOT_FOUND',
      )
      await problem(
        await submitBid(leader.url, leader.session, raise),
        409,
        'BID_REQUEST_ID_REUSED',
      )
      await problem(
        await submitBid(
          leader.url,
          { ...leader.session, csrfToken: 'invalid' },
          leader.intent,
        ),
        403,
        'FORBIDDEN',
      )
    })

    endNow(lotId)
    await waitForAuction(path, 'completed')

    for (const [author, original] of [
      [leader, accepted],
      [other, rejected],
    ] as const) {
      const saved = await read<Schemas['BidResponse']>(
        author.url,
        author.session,
      )

      assert.deepEqual(saved.decision, original.decision)
      assert.equal(saved.current.status, 'sold')
      assert.equal(saved.current.outcome?.finalPriceMinor, amountMinor)
      const repeat = await bidResponse(await author.send(), 200)
      assert.deepEqual(repeat.decision, saved.decision)
      assert.deepEqual(repeat.current, saved.current)
    }
  },
)

test(
  'bid validation and rejection priority preserve public state and delivery choice',
  withStorage,
  async () => {
    const { lotId, lotPath, path, startPrice, seller } = await publishedLot()
    const { session, quote } = await bidder(lotPath)
    const intent = { amountMinor: startPrice, deliveryQuoteId: quote.id }
    const url = bidPath(lotPath)
    await problem(
      await submitBid(url, { ...session, cookie: '' }, intent),
      401,
      'SESSION_REQUIRED',
    )
    await problem(
      await submitBid(url, { ...session, csrfToken: 'invalid' }, intent),
      403,
      'FORBIDDEN',
    )

    for (const raw of [
      '-1',
      '9007199254740992',
      '300000.00000000001',
      '"300000"',
    ]) {
      await problem(
        await submitBid(
          url,
          session,
          `{"amountMinor":${raw},"deliveryQuoteId":"${quote.id}"}`,
        ),
        400,
        'INVALID_REQUEST',
      )
    }

    await problem(await get(url, session), 404, 'BID_REQUEST_NOT_FOUND')

    const rejected = async (
      reason: Schemas['BidRejectionCode'],
      actor = session,
      amountMinor = 1,
    ) => {
      const result = await bidResponse(
        await submitBid(bidPath(lotPath), actor, {
          amountMinor,
          deliveryQuoteId: randomUUID(),
        }),
      )

      assert.equal(result.decision.outcome, 'rejected')
      assert.equal(result.decision.reason, reason)
    }

    await rejected('LOT_NOT_OPEN')
    openLot(lotId)
    const lot = await read<Schemas['Lot']>(lotPath)
    await rejected('SELLER_CANNOT_BID', seller)
    await rejected('PRICE_CHANGED')
    await rejected('DELIVERY_QUOTE_INVALID', session, startPrice)
    setBidRestriction(quote.id, 'block')
    await rejected('BIDDER_BLOCKED')
    assert.deepEqual((await read<Schemas['Lot']>(lotPath)).live, lot.live)
    runFixtureSql(
      "UPDATE auctions.auction_events SET status = 'paused' WHERE id = :'id';",
      'id',
      lot.auctionId,
    )
    await rejected('AUCTION_PAUSED')
    assert.equal(
      (await read<Schemas['AuctionSnapshot']>(path + '/snapshot')).status,
      'paused',
    )
    assert.equal(
      runFixtureSql(
        "SELECT locked_at IS NULL FROM auctions.delivery_quotes WHERE id = :'id';",
        'id',
        quote.id,
      ),
      't',
    )
  },
)

test(
  'the first bid waits for a concurrent pickup change and rejects the disabled point',
  withStorage,
  async () => {
    const { lotId, lotPath, startPrice } = await publishedLot()
    // Отдельный ПВЗ в конце списка, чтобы не менять выбор параллельных тестов.
    const pointId = 'f' + randomUUID().slice(1)
    runFixtureSql(
      `INSERT INTO auctions.pickup_points (id, city_id, address)
       VALUES (:'id', '${sellerCityId}', 'Проверка отключения ПВЗ');`,
      'id',
      pointId,
    )
    const { session, quote } = await bidder(lotPath, pointId)
    openLot(lotId)
    const before = await read<Schemas['Lot']>(lotPath)
    const response = await bidDuringPointDeactivation(pointId, () =>
      submitBid(bidPath(lotPath), session, {
        amountMinor: startPrice,
        deliveryQuoteId: quote.id,
      }),
    )

    const { decision, current } = await bidResponse(response)
    assert.equal(decision.outcome, 'rejected')
    assert.equal(decision.reason, 'DELIVERY_QUOTE_INVALID')
    assert.deepEqual(current, before.live)
    assert.equal(
      runFixtureSql(
        "SELECT locked_at IS NULL FROM auctions.delivery_quotes WHERE id = :'id';",
        'id',
        quote.id,
      ),
      't',
    )
  },
)

test(
  'waiting for the pickup choice crosses both deadlines before the bid is decided',
  withStorage,
  async () => {
    const { lotId, lotPath, startPrice, path } = await publishedLot()
    const { session, quote } = await bidder(lotPath)
    openLot(lotId)
    runFixtureSql(
      `WITH deadline AS (
         UPDATE auctions.lots SET ends_at = clock_timestamp() + interval '1300 milliseconds'
         WHERE id = (SELECT lot_id FROM auctions.delivery_quotes WHERE id = :'id')
         RETURNING id, auction_id, ends_at
       ), scheduled AS (
         UPDATE auctions.settlement_jobs j SET lot_id = d.id, due_at = d.ends_at
         FROM deadline d WHERE j.auction_id = d.auction_id
       )
       UPDATE auctions.delivery_quotes q SET expires_at = deadline.ends_at FROM deadline WHERE q.id = :'id';`,
      'id',
      quote.id,
    )

    const response = await bidWhileSelectionIsLocked(quote.id, () =>
      submitBid(bidPath(lotPath), session, {
        amountMinor: startPrice,
        deliveryQuoteId: quote.id,
      }),
    )

    const { decision, current } = await bidResponse(response)
    assert.equal(decision.outcome, 'rejected')
    assert.equal(decision.reason, 'BID_DEADLINE_PASSED')
    assert.ok(
      current.endsAt &&
        Date.parse(decision.decidedAt) >= Date.parse(current.endsAt),
    )
    assert.equal(current.currentPriceMinor, null)
    assert.equal(current.outcome, null)
    const closed = await waitForAuction(path, 'completed')
    assert.equal(closed.lastSettledLot?.outcome?.status, 'unsold')
  },
)

test(
  'the last exact total is accepted, overflow leaves no decision or price change',
  withStorage,
  async () => {
    const { lotId, lotPath, path } = await publishedLot()
    const { session, quote } = await bidder(lotPath)
    const amountMinor = Number.MAX_SAFE_INTEGER - quote.priceMinor
    // Имитация цены после длинной серии ставок. Сумма с доставкой ровно на границе API.
    openLot(lotId)
    runFixtureSql(
      `UPDATE auctions.lots SET current_price_minor = ${amountMinor} - 10000,
     leader_id = (SELECT buyer_id FROM auctions.delivery_quotes WHERE lot_id = :'id')
     WHERE id = :'id';`,
      'id',
      lotId,
    )
    const accepted = await bidResponse(
      await submitBid(bidPath(lotPath), session, {
        amountMinor,
        deliveryQuoteId: quote.id,
      }),
    )

    assert.equal(accepted.decision.outcome, 'accepted')
    assert.equal(accepted.decision.amountMinor, amountMinor)
    assert.equal(accepted.current.currentPriceMinor, amountMinor)
    assert.equal(accepted.current.nextBidMinor, amountMinor + 10_000)
    const url = bidPath(lotPath)
    await problem(
      await submitBid(url, session, {
        amountMinor: amountMinor + 10_000,
        deliveryQuoteId: quote.id,
      }),
      422,
      'VALIDATION_FAILED',
    )
    await problem(await get(url, session), 404, 'BID_REQUEST_NOT_FOUND')
    const snapshot = await read<Schemas['AuctionSnapshot']>(path + '/snapshot')
    assert.deepEqual(snapshot.activeLot, accepted.current)
  },
)
