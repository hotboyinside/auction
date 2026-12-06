import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { advanceFixture, auctionId, auctionPath, origin } from '../fixture.js'

type Snapshot = {
  auctionId: string
  auctionVersion: number
  activeLot: { currentPriceMinor: number }
}

async function readHttp(): Promise<Snapshot> {
  const response = await fetch(origin + auctionPath + '/snapshot')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')

  return response.json()
}

async function* stream(signal: AbortSignal, waitForRecovery = false) {
  const url = origin + auctionPath + '/stream'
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
        assert.equal(id, 'id: ' + auctionId + ':' + value.auctionVersion)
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
    assert.ok(
      update.activeLot.currentPriceMinor > initial.activeLot.currentPriceMinor,
    )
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
