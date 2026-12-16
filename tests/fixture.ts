import { execFileSync } from 'node:child_process'

export const origin = process.env.AUCTION_TEST_ORIGIN ?? 'http://127.0.0.1:8080'
export const auctionId = '50000000-0000-4000-8000-000000000001'
export const auctionPath = '/api/v1/auctions/' + auctionId

export function runFixtureSql(
  input: string,
  variable: 'id' | 'email',
  value: string,
) {
  return execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'sh',
      '-ec',
      'PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" exec psql -w -XAtq -h 127.0.0.1 -U auctions_owner -d auctions -v ON_ERROR_STOP=1 -v "$1"',
      'psql',
      variable + '=' + value,
    ],
    {
      input,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 10_000,
    },
  ).trim()
}

// Invoke the local database owner. The public API provides no fixture write route.
export function advanceFixture() {
  execFileSync(
    'docker',
    [
      'compose',
      'run',
      '--rm',
      '--no-deps',
      '--entrypoint',
      'psql',
      'fixture',
      '-X',
      '-f',
      '/fixtures/advance.sql',
    ],
    { stdio: 'pipe', timeout: 15_000 },
  )
}
