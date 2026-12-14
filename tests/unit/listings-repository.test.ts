import assert from 'node:assert/strict'
import test from 'node:test'
import { createListingsRepository } from '../../services/auctions/src/modules/listings/listings.repository.js'

test('listing timestamps are ISO strings before HTTP serialization', async () => {
  const timestamp = new Date('2026-12-14T12:34:56.789+03:00')
  const rows = new Map([
    ['submission', { submittedAt: timestamp }],
    ['decision', { recordedAt: timestamp }],
  ])

  const pool = {
    async query(_sql: string, [id]: [string]) {
      const row = rows.get(id)

      return { rows: row ? [row] : [] }
    },
  } as unknown as Parameters<typeof createListingsRepository>[0]

  const repository = createListingsRepository(pool)

  assert.equal(
    (await repository.submission('submission'))?.submittedAt,
    '2026-12-14T09:34:56.789Z',
  )
  assert.equal(
    (await repository.decision('decision'))?.recordedAt,
    '2026-12-14T09:34:56.789Z',
  )
  assert.equal(await repository.submission('missing'), undefined)
  assert.equal(await repository.decision('missing'), undefined)
})
