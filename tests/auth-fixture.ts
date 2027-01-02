import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { origin, runFixtureSql } from './fixture.js'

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
  table: 'email_challenges' | 'sessions' | 'uploads',
  id: string,
) {
  const target =
    table === 'sessions'
      ? "id = (SELECT session_id FROM auctions.email_challenges WHERE id = :'id')"
      : "id = :'id'"

  const expiry = "expires_at = clock_timestamp() - interval '1 second'"
  const timestamps =
    table === 'uploads'
      ? "created_at = clock_timestamp() - interval '25 hours', " + expiry
      : expiry

  runFixtureSql(
    `UPDATE auctions.${table} SET ${timestamps} WHERE ${target};`,
    'id',
    id,
  )
}

export type TestSession = { cookie: string; userId: string; csrfToken: string }

export function updateIdentityFixture(email: string, input: string) {
  runFixtureSql(input, 'email', email)
}

export async function loginWithCode(email: string) {
  const page = await fetch(origin)
  const cookie = page.headers.get('set-cookie')?.split(';')[0]
  assert.ok(cookie && cookie.startsWith('auction-guest='))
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

function fixtureSession(role: 'buyer' | 'editor', ...args: string[]) {
  return JSON.parse(
    execFileSync(
      'docker',
      [
        'compose',
        'exec',
        '-T',
        'auctions',
        'node',
        'tests/integration/fixtures/' + role + '-identity.mjs',
        ...args,
      ],
      { encoding: 'utf8', timeout: 10_000 },
    ),
  ) as TestSession
}

export function createBuyerSession(email?: string) {
  return email ? fixtureSession('buyer', email) : fixtureSession('buyer')
}

export function loginAsEditor(email: string) {
  return fixtureSession('editor', email)
}
