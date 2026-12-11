import { execFileSync } from 'node:child_process'

export const isStorageEnabled = process.env.AUCTION_TEST_STORAGE === '1'
export const publicOrigin =
  'http://127.0.0.1:' + (process.env.AUCTION_STORAGE_PORT ?? '8333')

export const internalOrigin = 'http://storage:8333'

export function storageCli(origin: string, ...args: string[]) {
  return execFileSync(
    'docker',
    [
      'compose',
      'run',
      '--rm',
      '--no-deps',
      '--entrypoint',
      'aws',
      'storage-init',
      '--profile',
      'auctions',
      '--endpoint-url',
      origin,
      ...args,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15_000 },
  ).trim()
}
