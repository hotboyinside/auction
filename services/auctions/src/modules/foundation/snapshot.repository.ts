type FixtureRow = {
  id: string
  version: number
  current_price_minor: number
  next_bid_minor: number
  ends_at: Date
  hard_ends_at: Date
  server_now: Date
}

type SnapshotDatabase = {
  query(sql: string, values: [id: string]): Promise<{ rows: FixtureRow[] }>
}

export function createSnapshotRepository(pool: SnapshotDatabase) {
  return {
    async findById(id: string) {
      const { rows } = await pool.query(
        'SELECT *, clock_timestamp() AS server_now FROM foundation.auction_snapshot WHERE id = $1',
        [id],
      )

      return rows[0]
    },
  }
}

export type SnapshotRepository = ReturnType<typeof createSnapshotRepository>
