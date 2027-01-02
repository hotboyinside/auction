import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import {
  deliveryLimits,
  listingLimits,
} from '../../packages/api-client/src/limits.js'
import {
  rabbitEventTypes,
  rabbitExchanges,
  readLotWonEvent,
} from '../../packages/event-contracts/src/index.js'
import {
  runSettlement,
  SettlementError,
} from '../../services/auctions/src/modules/live/settlement/settlement.service.js'
import { victoryMessage } from '../../services/auctions/src/outbox/victory.js'

const finalizedAt = new Date('2026-12-10T16:01:30.123Z')
const sale = {
  auctionId: randomUUID(),
  lotId: randomUUID(),
  outcomeId: randomUUID(),
  buyerId: randomUUID(),
  sellerId: randomUUID(),
  sellerAccountId: randomUUID(),
  title: 'Радиоприёмник',
  contents: 'Приёмник и паспорт',
  lotPriceMinor: 300_000,
}

const quote = {
  id: randomUUID(),
  pickupPoint: {
    id: randomUUID(),
    cityId: randomUUID(),
    city: 'Иваново',
    address: 'Почтовая улица, 9',
  },
  priceMinor: 35_000,
}

test('a victory uses the immutable outcome identity, time and locked delivery', () => {
  const message = victoryMessage({ ...sale, finalizedAt, quote })
  assert.equal(message.exchange, rabbitExchanges.orders)
  assert.deepEqual(readLotWonEvent(message.envelope), {
    id: sale.outcomeId,
    type: rabbitEventTypes.lotWon,
    version: 1,
    occurredAt: finalizedAt.toISOString(),
    payload: {
      ...sale,
      currency: 'RUB',
      finalizedAt: finalizedAt.toISOString(),
      deliveryQuoteId: quote.id,
      deliveryPoint: quote.pickupPoint,
      deliveryMinor: quote.priceMinor,
      totalMinor: 335_000,
    },
  })
})

test('the order consumer accepts the longest listing and pickup fields allowed by HTTP', () => {
  const { envelope } = victoryMessage({
    ...sale,
    finalizedAt,
    title: '📻'.repeat(listingLimits.maxTitleLength),
    contents: 'я'.repeat(listingLimits.maxContentsLength),
    quote: {
      ...quote,
      pickupPoint: {
        ...quote.pickupPoint,
        city: 'я'.repeat(deliveryLimits.maxCityNameLength),
        address: 'я'.repeat(deliveryLimits.maxAddressLength),
      },
    },
  })

  assert.deepEqual(readLotWonEvent(envelope), envelope)
})

test('the order consumer rejects inconsistent victories before recording them', () => {
  const { envelope } = victoryMessage({ ...sale, finalizedAt, quote })
  const { payload } = envelope
  assert.equal(readLotWonEvent({ ...envelope, type: 'otp.send' }), undefined)
  assert.equal(readLotWonEvent({ ...envelope, version: 2 }), undefined)

  for (const change of [
    { outcomeId: randomUUID() },
    { finalizedAt: new Date(0).toISOString() },
    { lotId: 'invalid' },
    { sellerAccountId: sale.buyerId },
    { currency: 'USD' },
    { deliveryMinor: -1, totalMinor: sale.lotPriceMinor - 1 },
    { totalMinor: sale.lotPriceMinor },
    {
      lotPriceMinor: Number.MAX_SAFE_INTEGER,
      totalMinor: Number.MAX_SAFE_INTEGER + quote.priceMinor,
    },
    { title: '' },
    { contents: 'x'.repeat(1501) },
    { deliveryPoint: { ...quote.pickupPoint, cityId: '' } },
    { deliveryPoint: { ...quote.pickupPoint, phone: 'private' } },
  ]) {
    assert.equal(
      readLotWonEvent({ ...envelope, payload: { ...payload, ...change } }),
      undefined,
    )
  }
})

test('a victory never queues a rounded order total', () => {
  const lotPriceMinor = Number.MAX_SAFE_INTEGER - quote.priceMinor
  const message = victoryMessage({ ...sale, lotPriceMinor, finalizedAt, quote })
  assert.equal(message.envelope.payload.totalMinor, Number.MAX_SAFE_INTEGER)
  assert.throws(
    () =>
      victoryMessage({
        ...sale,
        lotPriceMinor: lotPriceMinor + 1,
        finalizedAt,
        quote,
      }),
    /Invalid order total/,
  )
})

test('a failed retry keeps the original settlement failure and job identity', async () => {
  const { auctionId, lotId } = sale
  const cause = new Error('Failed to read the active lot')
  const deferError = new Error('Failed to postpone the job')
  const steps: string[] = []
  const client = {
    async query(sql: string) {
      if (sql.startsWith('BEGIN') || sql === 'ROLLBACK') {
        steps.push(sql.startsWith('BEGIN') ? 'BEGIN' : 'ROLLBACK')

        return
      }

      if (sql.includes('SKIP LOCKED')) {
        return { rows: [{ id: auctionId }] }
      }

      if (sql.includes('FROM auctions.settlement_jobs')) {
        return { rows: [{ auctionId, lotId, status: 'live' }] }
      }

      assert.match(sql, /FROM auctions.lots/)
      throw cause
    },
    release() {
      steps.push('release')
    },
  }

  const pool = {
    connect: async () => client,
    async query(sql: string, values: unknown[]) {
      assert.match(sql, /UPDATE auctions.settlement_jobs/)
      assert.deepEqual(values.slice(0, 2), [auctionId, lotId])
      steps.push('defer')
      throw deferError
    },
  } as unknown as Parameters<typeof runSettlement>[0]

  await assert.rejects(runSettlement(pool), (error) => {
    assert.ok(error instanceof SettlementError)
    assert.equal(error.auctionId, auctionId)
    assert.equal(error.lotId, lotId)
    assert.equal(error.cause, cause)
    assert.equal(error.deferError, deferError)

    return true
  })
  assert.deepEqual(steps, ['BEGIN', 'ROLLBACK', 'release', 'defer'])
})
