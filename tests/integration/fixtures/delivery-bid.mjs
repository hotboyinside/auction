import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import {
  databaseTime,
  withTransaction,
} from '../../../packages/postgres/dist/index.js'
import { buildApp } from '../../../services/auctions/dist/app.js'
import { readConfig } from '../../../services/auctions/dist/config.js'
import { getPostgresPool } from '../../../services/auctions/dist/plugins/postgres.js'
import { createAuctionsRepository } from '../../../services/auctions/dist/modules/auctions/auctions.repository.js'
import {
  createDeliveryRepository,
  findQuote,
  lockSelection,
} from '../../../services/auctions/dist/modules/delivery/delivery.repository.js'
import { prepareDeliveryForBid } from '../../../services/auctions/dist/modules/delivery/delivery.service.js'

const { fixtureEnabled, databaseUrl } = readConfig()
assert.ok(fixtureEnabled && databaseUrl)
const [buyerId, ...quotes] = process.argv.slice(2)
const [old, current, alternative] = quotes.map((value) => JSON.parse(value))
const app = buildApp({ databaseUrl })

try {
  await app.ready()
  const pool = getPostgresPool(app)
  const auctions = createAuctionsRepository(pool)
  const delivery = createDeliveryRepository(pool)
  const run = (operation) =>
    withTransaction(pool, operation, { requiresReadCommitted: true })
  const input = {
    buyerId,
    lotId: current.lotId,
    deliveryQuoteId: current.id,
  }

  async function prepare(client, bid) {
    await auctions.lockLot(client, bid.lotId)

    return prepareDeliveryForBid(client, bid)
  }

  for (const invalid of [
    { ...input, buyerId: randomUUID() },
    { ...input, lotId: randomUUID() },
    { ...input, deliveryQuoteId: old.id },
  ]) {
    await run(async (client) => {
      const decision = await prepare(client, invalid)
      assert.equal(decision.quote, null)
      assert.equal(await decision.lock(), null)
    })
  }

  // Другая вкладка удерживает выбор ПВЗ до истечения котировки.
  const lifetimeMs = 500
  const expiringId = await run((client) =>
    delivery.issue(
      client,
      buyerId,
      input.lotId,
      {
        point: current.pickupPoint,
        priceMinor: current.priceMinor,
        estimatedDays: current.estimatedDays,
      },
      lifetimeMs,
    ),
  )
  const expiring = await delivery.quote(buyerId, input.lotId, expiringId)
  let waitingBid
  await run(async (blocker) => {
    await lockSelection(blocker, buyerId, input.lotId)
    waitingBid = run(async (client) => {
      const decision = await prepare(client, {
        ...input,
        deliveryQuoteId: expiringId,
      })
      assert.ok(decision.decidedAt >= expiring.expiresAt)
      assert.equal(decision.quote, null)
      assert.equal(await decision.lock(), null)
    })

    // Убеждаемся, что вторая транзакция действительно ждёт до истечения TTL.
    for (;;) {
      const { rows } = await blocker.query(
        `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
          AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`,
      )
      const remainingMs = expiring.expiresAt - (await databaseTime(blocker))
      assert.ok(remainingMs > 0, 'Expected a waiting bid before expiry')

      if (rows.length) {
        await delay(remainingMs + 1)
        break
      }

      await delay(5)
    }
  })
  await waitingBid

  // Откат решения о ставке обязан отменить и выбор доставки.
  const rollback = new Error('Rejected bid')
  await assert.rejects(
    run(async (client) => {
      const decision = await prepare(client, input)
      assert.deepEqual(decision.quote, current)
      const result = await decision.lock()
      assert.equal(result?.status, 'locked')
      throw rollback
    }),
    rollback,
  )

  await run(async (client) => {
    const decision = await prepare(client, input)
    assert.deepEqual(decision.quote, current)
  })

  const attempts = [current, alternative].map(({ id }) =>
    run(async (client) => {
      const decision = await prepare(client, { ...input, deliveryQuoteId: id })
      const locked = await decision.lock()

      if (locked) {
        const row = await findQuote(client, buyerId, input.lotId, id)
        assert.deepEqual(row.lockedAt, decision.decidedAt)
      }

      return locked
    }),
  )
  const locked = (await Promise.all(attempts)).filter(Boolean)
  assert.equal(locked.length, 1)
  await run(async (client) => {
    const decision = await prepare(client, {
      ...input,
      deliveryQuoteId: locked[0].id,
    })
    assert.deepEqual(decision.quote, locked[0])
    assert.deepEqual(await decision.lock(), locked[0])
  })
} finally {
  await app.close()
}
