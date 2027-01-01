import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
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
import { endNow, startNow } from '../settlement-fixture.js'
import { isStorageEnabled } from '../storage-fixture.js'
import {
  advanceFixture,
  auctionPath,
  origin,
  runFixtureSql,
} from '../fixture.js'

type Snapshot = components['schemas']['AuctionSnapshot']

async function readHttp(): Promise<Snapshot> {
  const response = await fetch(origin + auctionPath + '/snapshot')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')

  return response.json()
}

async function* stream(
  signal: AbortSignal,
  waitForRecovery = false,
  path = auctionPath,
) {
  const url = origin + path + '/stream'
  let response = await fetch(url, { signal })

  while (waitForRecovery && response.status === 503) {
    await response.body?.cancel()
    await delay(200, undefined, { signal })
    response = await fetch(url, { signal })
  }

  assert.equal(response.status, 200)
  assert.match(
    response.headers.get('content-type') ?? '',
    /^text\/event-stream/,
  )
  assert.ok(response.body)

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let remainder = ''

  try {
    while (true) {
      const { value, done } = await reader.read()

      if (done) {
        return
      }

      remainder += value
      const frames = remainder.split('\n\n')
      remainder = frames.pop() ?? ''

      for (const frame of frames) {
        const [id, event, data] = frame.split('\n')
        assert.equal(event, 'event: auction.snapshot')
        assert.ok(data?.startsWith('data: '))
        const value = JSON.parse(data.slice(6)) as Snapshot
        assert.equal('/api/v1/auctions/' + value.auctionId, path)
        assert.equal(id, 'id: ' + value.auctionId + ':' + value.auctionVersion)
        yield value
      }
    }
  } finally {
    await reader.cancel()
  }
}

test('migration reruns leave both PostgreSQL databases usable and separate', async () => {
  const rerun = execFileSync('docker', ['compose', 'run', '--rm', 'migrate'], {
    timeout: 20_000,
  })

  assert.equal(
    (rerun.toString().match(/Already applied 000-bootstrap\.sql/g) ?? [])
      .length,
    2,
  )

  const psql = (dbname: string, command: string) =>
    execFileSync(
      'docker',
      [
        'compose',
        'exec',
        '-T',
        'postgres',
        'sh',
        '-ec',
        'PGPASSWORD="$AUCTION_DB_APP_PASSWORD" psql -w -X -h 127.0.0.1 -U auctions_app -d "$1" -v ON_ERROR_STOP=1 -c "$2"',
        'psql',
        dbname,
        command,
      ],
      { timeout: 8_000, stdio: 'pipe' },
    )

  assert.match(psql('auctions', 'SELECT 1').toString(), /1 row/)
  assert.throws(
    () => psql('deals', 'SELECT 1'),
    /permission denied for database/,
  )
  assert.throws(
    () => psql('auctions', 'CREATE TABLE auctions.forbidden(id integer)'),
    /permission denied for schema/,
  )

  assert.throws(
    () =>
      execFileSync(
        'docker',
        [
          'compose',
          'run',
          '--rm',
          '--no-deps',
          '--entrypoint',
          'sh',
          'migrate',
          '-ec',
          'PGHOST=postgres PGUSER=auctions_owner PGDATABASE=auctions PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" psql -X -v name=000-bootstrap.sql -v sha256=changed -f /migrations/apply.sql',
        ],
        { timeout: 15_000, stdio: 'pipe' },
      ),
    /division by zero/,
  )
  assert.match(psql('auctions', 'SELECT 1').toString(), /1 row/)
})

test('SSE reopens after its PostgreSQL LISTEN connection is lost', async () => {
  const signal = AbortSignal.timeout(20_000)
  const original = stream(signal)

  try {
    assert.ok((await original.next()).value)
    const disconnected = original.next().then(
      ({ done }) => done,
      () => !signal.aborted,
    )

    const terminated = execFileSync(
      'docker',
      [
        'compose',
        'exec',
        '-T',
        'postgres',
        'sh',
        '-ec',
        'PGPASSWORD="$AUCTION_DB_APP_PASSWORD" psql -w -XAt -h 127.0.0.1 -U auctions_app -d auctions -v ON_ERROR_STOP=1 -c "$1"',
        'psql',
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = current_user AND datname = current_database() AND query = 'LISTEN foundation_auction'",
      ],
      { timeout: 8_000, encoding: 'utf8' },
    )

    assert.equal(terminated.trim(), 't')
    assert.equal(await disconnected, true)
  } finally {
    await original.return()
  }

  const recovered = stream(signal, true)

  try {
    const snapshot = (await recovered.next()).value
    assert.ok(snapshot)
    advanceFixture()
    const update = (await recovered.next()).value
    assert.equal(update?.auctionVersion, snapshot.auctionVersion + 1)
  } finally {
    await recovered.return()
  }
})

test('PostgreSQL commit updates SSE and a new connection starts at the latest version', async () => {
  const initial = await readHttp()
  const frames = stream(AbortSignal.timeout(20_000))

  try {
    assert.equal(
      (await frames.next()).value?.auctionVersion,
      initial.auctionVersion,
    )
    advanceFixture()
    const update = (await frames.next()).value
    assert.equal(update?.auctionVersion, initial.auctionVersion + 1)
    assert.ok(update)
    const currentPrice = update.activeLot?.currentPriceMinor
    const initialPrice = initial.activeLot?.currentPriceMinor
    assert.ok(
      typeof currentPrice === 'number' && typeof initialPrice === 'number',
    )
    assert.ok(currentPrice > initialPrice)
  } finally {
    await frames.return()
  }

  const reconnected = stream(AbortSignal.timeout(7000))

  try {
    assert.equal(
      (await reconnected.next()).value?.auctionVersion,
      (await readHttp()).auctionVersion,
    )
  } finally {
    await reconnected.return()
  }
})

// Проверки одного LISTEN идут последовательно, включая принудительный разрыв выше.
test(
  'a committed bid updates the public lot, snapshot and anonymous SSE observer',
  {
    skip: !isStorageEnabled,
    timeout: 60_000,
  },
  async () => {
    const { path, lotPath, lotId, startPrice } = await publishedLot()
    openLot(lotId, 15)
    const { session, quote } = await bidder(lotPath)
    // Обновление должно прийти по NOTIFY раньше периодического снимка через 10 секунд.
    const frames = stream(AbortSignal.timeout(8_000), false, path)

    try {
      const initial = (await frames.next()).value
      assert.ok(initial)
      const result = await bidResponse(
        await submitBid(bidPath(lotPath), session, {
          amountMinor: startPrice,
          deliveryQuoteId: quote.id,
        }),
      )

      assert.equal(result.decision.outcome, 'accepted')
      const update = (await frames.next()).value
      assert.ok(update)
      assert.equal(update.auctionVersion, initial.auctionVersion + 1)
      assert.equal(
        result.current.endsAt,
        new Date(Date.parse(result.decision.decidedAt) + 20_000).toISOString(),
      )
      const snapshot = await read<Snapshot>(path + '/snapshot')
      const lot = await read<components['schemas']['Lot']>(lotPath)

      assert.equal(snapshot.auctionVersion, update.auctionVersion)
      assert.deepEqual(snapshot.activeLot, result.current)
      assert.deepEqual(lot.live, result.current)
      assert.deepEqual(update.activeLot, result.current)

      for (const secret of [
        session.userId,
        quote.id,
        result.decision.id,
        quote.pickupPoint.address,
      ]) {
        assert.ok(!JSON.stringify([snapshot, update, lot]).includes(secret))
      }
    } finally {
      await frames.return()
    }
  },
)

test(
  'SSE observes automatic opening and unsold closing, including a fresh connection after completion',
  { skip: !isStorageEnabled, timeout: 60_000 },
  async () => {
    const { path, auctionId, lotId, lotPath, startPrice } = await publishedLot()
    const { session, quote } = await bidder(lotPath)
    const early = await bidResponse(
      await submitBid(bidPath(lotPath), session, {
        amountMinor: startPrice,
        deliveryQuoteId: quote.id,
      }),
    )

    assert.equal(early.decision.outcome, 'rejected')
    assert.equal(early.decision.reason, 'LOT_NOT_OPEN')

    const frames = stream(AbortSignal.timeout(8_000), false, path)

    try {
      const initial = (await frames.next()).value
      assert.ok(initial)
      assert.equal(initial.status, 'scheduled')
      assert.equal(initial.activeLot, null)
      startNow(auctionId)
      const live = (await frames.next()).value
      assert.ok(live)
      assert.equal(live.status, 'live')
      assert.equal(live.auctionVersion, initial.auctionVersion + 1)
      assert.equal(live.activeLot?.lotId, lotId)
      assert.equal(live.activeLot?.nextBidMinor, startPrice)
      assert.ok(live.activeLot?.hardEndsAt && live.activeLot.endsAt)
      assert.equal(
        Date.parse(live.activeLot.hardEndsAt) -
          Date.parse(live.activeLot.endsAt),
        210_000,
      )

      endNow(lotId)
      const closed = (await frames.next()).value
      assert.ok(closed)
      assert.equal(closed.status, 'completed')
      assert.equal(closed.auctionVersion, live.auctionVersion + 1)
      assert.equal(closed.activeLot, null)
      assert.equal(closed.lastSettledLot?.lotId, lotId)
      assert.equal(closed.lastSettledLot?.outcome?.status, 'unsold')
      assert.equal(closed.lastSettledLot.outcome.finalPriceMinor, null)
      assert.equal(
        runFixtureSql(
          `SELECT o.status, m.id IS NULL FROM auctions.lot_outcomes o
           LEFT JOIN auctions.message_outbox m ON m.id = o.id WHERE o.lot_id = :'id';`,
          'id',
          lotId,
        ),
        'unsold|t',
      )
      const reconnected = stream(AbortSignal.timeout(5_000), false, path)

      try {
        const current = (await reconnected.next()).value
        assert.equal(current?.auctionVersion, closed.auctionVersion)
        assert.deepEqual(current?.lastSettledLot, closed.lastSettledLot)
      } finally {
        await reconnected.return()
      }
    } finally {
      await frames.return()
    }
  },
)
