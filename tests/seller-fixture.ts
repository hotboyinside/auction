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

const appPsql = [
  'compose',
  'exec',
  '-T',
  'postgres',
  'sh',
  '-ec',
  'PGPASSWORD="$AUCTION_DB_APP_PASSWORD" exec psql -w -XAtq -h 127.0.0.1 -U auctions_app -d auctions -v ON_ERROR_STOP=1 "$@"',
  'psql',
]

export function reviewDuringAccountChange(
  accountId: string,
  startReview: () => Promise<Response>,
  applyChange: (execute: (sql: string) => void) => void,
) {
  return withRowLock('accounts', accountId, 1, startReview, applyChange)
}

export function raceOnListing(
  listingId: string,
  first: () => Promise<Response>,
  second: () => Promise<Response>,
) {
  return withRowLock('listings', listingId, 2, () =>
    Promise.all([first(), second()] as const),
  )
}

export function raceOnAuction(
  auctionId: string,
  first: () => Promise<Response>,
  second: () => Promise<Response>,
) {
  return withRowLock('auction_events', auctionId, 2, () =>
    Promise.all([first(), second()] as const),
  )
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

async function withRowLock<T>(
  table: 'accounts' | 'listings' | 'auction_events',
  rowId: string,
  expectedWaiters: number,
  start: () => Promise<T>,
  applyChange?: (execute: (sql: string) => void) => void,
) {
  const lock = spawn('docker', [...appPsql, '-v', 'owner=' + rowId], {
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 8_000,
  })

  const exited = once(lock, 'exit')
  const lines = createInterface({ input: lock.stdout })
  let pending: Promise<T> | undefined

  try {
    const locked = once(lines, 'line')
    lock.stdin.write(
      `BEGIN;\nSELECT id FROM auctions.${table} WHERE id = :'owner' FOR NO KEY UPDATE \\gset\nSELECT pg_backend_pid();\n`,
    )
    const pid = await Promise.race([
      locked.then(([line]) => String(line)),
      exited.then(() => ''),
    ])

    assert.match(pid, /^\d+$/)

    pending = start()
    // Собираем ошибку запроса и при неудаче самого барьера.
    pending.catch(() => undefined)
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
      `Expected ${expectedWaiters} blocked requests on ${table}, found ${waiters}`,
    )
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
