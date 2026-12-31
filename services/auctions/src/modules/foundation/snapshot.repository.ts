import type { Pool } from 'pg'
import { findPublishedSnapshot } from '../live/snapshot/snapshot.repository.js'

type FixtureRow = {
  id: string
  version: number
  current_price_minor: number
  next_bid_minor: number
  ends_at: Date
  hard_ends_at: Date
  server_now: Date
}

export function createSnapshotRepository(pool: Pool, fixtureEnabled = false) {
  return {
    async findById(id: string) {
      const published = await findPublishedSnapshot(pool, id)

      if (published || !fixtureEnabled) {
        return published
      }

      const { rows } = await pool.query<FixtureRow>(
        'SELECT *, clock_timestamp() AS server_now FROM foundation.auction_snapshot WHERE id = $1',
        [id],
      )

      return rows[0]
    },
  }
}

export type SnapshotRepository = ReturnType<typeof createSnapshotRepository>
