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

export async function approveSeller(seller: TestSession) {
  const editor = createTestEditor()
  const profile = await fetch(origin + '/api/v1/me/seller-profile', {
    method: 'PUT',
    headers: writeHeaders(seller, randomUUID(), {
      'content-type': 'application/json',
    }),
    body: JSON.stringify({
      displayName: 'Продавец',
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

export async function reviewDuringAccountChange(
  accountId: string,
  startReview: () => Promise<Response>,
  applyChange: (execute: (sql: string) => void) => void,
) {
  const lock = spawn('docker', [...appPsql, '-v', 'owner=' + accountId], {
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 8_000,
  })

  const exited = once(lock, 'exit')
  const lines = createInterface({ input: lock.stdout })
  let review: Promise<Response> | undefined

  try {
    const locked = once(lines, 'line')
    lock.stdin.write(
      "BEGIN;\nSELECT id FROM auctions.accounts WHERE id = :'owner' FOR NO KEY UPDATE \\gset\nSELECT pg_backend_pid();\n",
    )
    const pid = await Promise.race([
      locked.then(([line]) => String(line)),
      exited.then(() => ''),
    ])

    assert.match(pid, /^\d+$/)

    review = startReview()
    let isWaiting = false

    for (let attempt = 0; attempt < 20 && !isWaiting; attempt++) {
      const blocking = execFileSync(
        'docker',
        [...appPsql, '-v', 'blocker=' + pid],
        {
          input:
            "SELECT EXISTS (SELECT FROM pg_stat_activity WHERE usename = current_user AND :'blocker'::int = ANY(pg_blocking_pids(pid)));",
          encoding: 'utf8',
          timeout: 2_000,
        },
      )

      isWaiting = blocking.trim() === 't'

      if (!isWaiting) {
        await delay(25)
      }
    }

    assert.ok(isWaiting, 'The review should be waiting for the account lock')
    applyChange((sql) => lock.stdin.write(sql + '\n'))
    lock.stdin.end('COMMIT;\n')
    assert.equal((await exited)[0], 0)

    return await review
  } finally {
    if (!lock.stdin.destroyed && !lock.stdin.writableEnded) {
      lock.stdin.end('ROLLBACK;\n')
    }

    await exited
    await review?.catch(() => undefined)
    lines.close()
  }
}
