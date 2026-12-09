import { execFileSync } from 'node:child_process'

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
