import { execFileSync } from 'node:child_process'

export const origin = process.env.AUCTION_TEST_ORIGIN ?? 'http://127.0.0.1:8080'
export const auctionId = '50000000-0000-4000-8000-000000000001'
export const auctionPath = '/api/v1/auctions/' + auctionId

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
