import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { origin } from './fixture.js'

const readCode = `
const { Client } = require('./services/auctions/node_modules/pg');
const { createDecipheriv, createHmac } = require('node:crypto');
async function run() {
  const id = process.argv[1];
  const db = new Client({ connectionString: process.env.AUCTIONS_DATABASE_URL });
  await db.connect();
  try {
    const { rows } = await db.query(
      'SELECT encrypted_code FROM auctions.email_challenge_outbox WHERE challenge_id = $1', [id],
    );
    const bytes = Buffer.from(rows[0].encrypted_code, 'base64url');
    const key = createHmac('sha256', process.env.AUCTIONS_AUTH_SECRET)
      .update('email-otp-outbox-key').digest();
    const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from(id));
    cipher.setAuthTag(bytes.subarray(12, 28));
    process.stdout.write(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]));
  } finally {
    await db.end();
  }
}
run().catch(() => { process.exitCode = 1; });
`

// Read the test outbox until the email worker can deliver to a local inbox.
export function readFixtureCode(challengeId: string) {
  return execFileSync(
    'docker',
    ['compose', 'exec', '-T', 'auctions', 'node', '-e', readCode, challengeId],
    { encoding: 'utf8', timeout: 10_000 },
  )
}

export function expireFixture(
  table: 'email_challenges' | 'sessions',
  id: string,
) {
  const target =
    table === 'sessions'
      ? "id = (SELECT session_id FROM auctions.email_challenges WHERE id = :'id')"
      : "id = :'id'"

  execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'sh',
      '-ec',
      'PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" psql -w -X -h 127.0.0.1 -U auctions_owner -d auctions -v ON_ERROR_STOP=1 -v id="$1"',
      'psql',
      id,
    ],
    {
      input: `UPDATE auctions.${table} SET expires_at = clock_timestamp() - interval '1 second' WHERE ${target};`,
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 10_000,
    },
  )
}

export type TestSession = { cookie: string; userId: string; csrfToken: string }

export function updateIdentityFixture(email: string, input: string) {
  execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'sh',
      '-ec',
      'PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" exec psql -w -X -h 127.0.0.1 -U auctions_owner -d auctions -v ON_ERROR_STOP=1 -v email="$1"',
      'psql',
      email,
    ],
    { input, stdio: ['pipe', 'pipe', 'pipe'], timeout: 10_000 },
  )
}

export async function loginWithCode(email: string) {
  const page = await fetch(origin)
  const cookie = page.headers.get('set-cookie')?.split(';')[0]
  assert.ok(cookie?.startsWith('auction-guest='))
  await page.body?.cancel()
  const headers = { origin, cookie, 'content-type': 'application/json' }
  const path = origin + '/api/v1/auth/email-challenges'
  const issue = await fetch(path, {
    method: 'POST',
    headers: { ...headers, 'idempotency-key': randomUUID() },
    body: JSON.stringify({ email }),
  })

  assert.equal(issue.status, 202)
  const { id } = (await issue.json()) as { id: string }
  const confirmation = await fetch(path + '/' + id + '/session', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ code: readFixtureCode(id) }),
  })

  assert.equal(confirmation.status, 200)
  const { userId, csrfToken, roles } = (await confirmation.json()) as Omit<
    TestSession,
    'cookie'
  > & { roles: string[] }

  assert.deepEqual(roles, ['buyer'])
  const access = confirmation.headers
    .getSetCookie()
    .find((entry) => entry.startsWith('__Host-auction-session='))
    ?.split(';')[0]

  assert.ok(access)

  return { cookie: access, userId, csrfToken }
}

export function loginAsEditor(email: string) {
  return JSON.parse(
    execFileSync(
      'docker',
      [
        'compose',
        'exec',
        '-T',
        'auctions',
        'node',
        'tests/integration/fixtures/editor-identity.mjs',
        email,
      ],
      { encoding: 'utf8', timeout: 10_000 },
    ),
  ) as TestSession
}
