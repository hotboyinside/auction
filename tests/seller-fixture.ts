import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import {
  loginAsEditor,
  updateIdentityFixture,
  type TestSession,
} from './auth-fixture.js'
import { origin } from './fixture.js'

export const sellerCityId = '60000000-0000-4000-8000-000000000001'

export function createTestEditor() {
  const email = randomUUID() + '@example.test'
  updateIdentityFixture(
    email,
    "INSERT INTO auctions.editor_invitations (id, email) VALUES (gen_random_uuid(), :'email');",
  )

  return loginAsEditor(email)
}

export function writeHeaders(
  session: TestSession,
  key: string,
  extra?: Record<string, string>,
) {
  return {
    origin,
    cookie: session.cookie,
    'x-csrf-token': session.csrfToken,
    'idempotency-key': key,
    ...extra,
  }
}

export async function approveSeller(
  seller: TestSession,
  displayName = 'Продавец',
) {
  const editor = createTestEditor()
  const profile = await fetch(origin + '/api/v1/me/seller-profile', {
    method: 'PUT',
    headers: writeHeaders(seller, randomUUID(), {
      'content-type': 'application/json',
    }),
    body: JSON.stringify({
      displayName,
      phone: '+70000000000',
      shippingCityId: sellerCityId,
      acceptsDispatchTerms: true,
    }),
  })

  assert.equal(profile.status, 201)
  const { id } = await profile.json()
  const etag = profile.headers.get('etag')
  assert.ok(etag)
  const review = await fetch(
    origin + '/api/v1/editor/seller-profiles/' + id + '/decisions',
    {
      method: 'POST',
      headers: writeHeaders(editor, randomUUID(), {
        'content-type': 'application/json',
        'if-match': etag,
      }),
      body: JSON.stringify({ decision: 'approve' }),
    },
  )

  assert.equal(review.status, 201)
  await review.body?.cancel()

  return editor
}

const psql = ['compose', 'exec', '-T', 'postgres', 'sh', '-ec']

const appPsql = [
  ...psql,
  'PGPASSWORD="$AUCTION_DB_APP_PASSWORD" exec psql -w -XAtq -h 127.0.0.1 -U auctions_app -d auctions -v ON_ERROR_STOP=1 "$@"',
  'psql',
]

const ownerPsql = [
  ...psql,
  'PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" exec psql -w -XAtq -h 127.0.0.1 -U auctions_owner -d auctions -v ON_ERROR_STOP=1 "$@"',
  'psql',
]

export function reviewDuringAccountChange(
  accountId: string,
  startReview: () => Promise<Response>,
  applyChange: (execute: (sql: string) => void) => void,
) {
  return withLock('accounts', accountId, 1, startReview, applyChange)
}

export function raceOnListing(
  listingId: string,
  first: () => Promise<Response>,
  second: () => Promise<Response>,
) {
  return withLock('listings', listingId, 2, () =>
    Promise.all([first(), second()] as const),
  )
}

export function raceOnAuction(
  auctionId: string,
  first: () => Promise<Response>,
  second: () => Promise<Response>,
) {
  return withLock('auction_events', auctionId, 2, () =>
    Promise.all([first(), second()] as const),
  )
}

export function whileAuctionIsLocked<T>(
  auctionId: string,
  run: () => Promise<T>,
) {
  return withLock('auction_events', auctionId, 0, run)
}

export function withdrawDuringStart(
  auctionId: string,
  withdraw: () => Promise<Response>,
  schedule: string,
) {
  return withLock('auction_events', auctionId, 1, withdraw, (execute) => {
    execute(schedule)
  })
}

export function duringLotLockWait(
  lotId: string,
  start: () => void,
  whileWaiting: () => void,
) {
  return withLock('lots', lotId, 1, async () => start(), whileWaiting)
}

// Второй запрос может ждать первый, который уже ждёт блокировку теста.
// Считаем разные процессы во всей цепочке ожидания именно этой транзакции.
const countWaiters = `
  WITH RECURSIVE blocked(pid) AS (
    SELECT :'blocker'::int
    UNION
    SELECT a.pid FROM pg_stat_activity a
    JOIN blocked b ON b.pid = ANY(pg_blocking_pids(a.pid))
    WHERE a.usename = current_user AND a.datname = current_database()
  )
  SELECT count(*) FROM blocked WHERE pid <> :'blocker'::int;
`

export function bidDuringPointDeactivation(
  pointId: string,
  start: () => Promise<Response>,
) {
  return withLock('pickup_points', pointId, 1, start, (execute) => {
    execute(
      "UPDATE auctions.pickup_points SET is_active = false WHERE id = :'owner';",
    )
  })
}

export function whilePickupPointIsLocked<T>(
  pointId: string,
  run: () => Promise<T>,
) {
  return withLock('pickup_points', pointId, 0, run)
}

// Сравниваем начало реального ожидания с обоими дедлайнами на часах PostgreSQL.
// Даже если опрос задержался, время начала ожидания остаётся доступным до COMMIT.
const selectionWait = `
  SELECT locks.waitstart < q.expires_at AND locks.waitstart < l.ends_at
  FROM pg_locks locks
  JOIN auctions.delivery_quotes q ON q.id = :'quote'
  JOIN auctions.lots l ON l.id = q.lot_id
  WHERE locks.locktype = 'advisory' AND NOT locks.granted
    AND :'blocker'::int = ANY(pg_blocking_pids(locks.pid));
`

export function bidWhileSelectionIsLocked(
  quoteId: string,
  start: () => Promise<Response>,
) {
  return withLock('delivery_selection', quoteId, 1, start, (execute) => {
    execute(`SELECT pg_sleep(GREATEST(0, extract(epoch FROM expires_at - clock_timestamp())))
             FROM auctions.delivery_quotes WHERE id = :'owner';`)
  })
}

async function withLock<T>(
  resource:
    | 'accounts'
    | 'listings'
    | 'lots'
    | 'auction_events'
    | 'delivery_selection'
    | 'pickup_points',
  rowId: string,
  expectedWaiters: number,
  start: () => Promise<T>,
  applyChange?: (execute: (sql: string) => void) => void,
) {
  const script = resource === 'pickup_points' ? ownerPsql : appPsql
  const lock = spawn(
    'docker',
    [...script, '-v', 'owner=' + rowId, '-v', 'id=' + rowId],
    {
      stdio: ['pipe', 'pipe', 'inherit'],
      timeout: 8_000,
    },
  )

  const exited = once(lock, 'exit')
  const lines = createInterface({ input: lock.stdout })
  let pending: Promise<T> | undefined

  try {
    const locked = once(lines, 'line')
    const acquire =
      resource === 'delivery_selection'
        ? `SELECT pg_advisory_xact_lock(hashtextextended(
           jsonb_build_array('delivery-selection'::text, buyer_id, lot_id)::text, 0
         )) FROM auctions.delivery_quotes WHERE id = :'owner'`
        : `SELECT id FROM auctions.${resource} WHERE id = :'owner' FOR NO KEY UPDATE`

    lock.stdin.write(`BEGIN;\n${acquire} \\gset\nSELECT pg_backend_pid();\n`)
    const pid = await Promise.race([
      locked.then(([line]) => String(line)),
      exited.then(() => ''),
    ])

    assert.match(pid, /^\d+$/)

    pending = start()
    // Собираем ошибку запроса и при неудаче самого барьера.
    pending.catch(() => undefined)

    // Удерживаем строку до завершения всех запросов, которым она не нужна.
    if (expectedWaiters === 0) {
      const result = await pending
      lock.stdin.end('COMMIT;\n')
      assert.equal((await exited)[0], 0)

      return result
    }

    let waiters = 0

    for (let attempt = 0; attempt < 20; attempt++) {
      const blocking = execFileSync(
        'docker',
        [...appPsql, '-v', 'blocker=' + pid],
        {
          input: countWaiters,
          encoding: 'utf8',
          timeout: 2_000,
        },
      )

      waiters = Number(blocking.trim())

      if (waiters >= expectedWaiters) {
        break
      }

      await delay(25)
    }

    assert.equal(
      waiters,
      expectedWaiters,
      `Expected ${expectedWaiters} blocked requests on ${resource}, found ${waiters}`,
    )

    if (resource === 'delivery_selection') {
      const wasWaitingBeforeDeadline = execFileSync(
        'docker',
        [...appPsql, '-v', 'blocker=' + pid, '-v', 'quote=' + rowId],
        { input: selectionWait, encoding: 'utf8', timeout: 2_000 },
      ).trim()

      assert.equal(
        wasWaitingBeforeDeadline,
        't',
        'Bid must start waiting before both deadlines',
      )
    }

    applyChange?.((sql) => lock.stdin.write(sql + '\n'))
    lock.stdin.end('COMMIT;\n')
    assert.equal((await exited)[0], 0)

    return await pending
  } finally {
    if (!lock.stdin.destroyed && !lock.stdin.writableEnded) {
      lock.stdin.end('ROLLBACK;\n')
    }

    await exited
    await pending?.catch(() => undefined)
    lines.close()
  }
}
