import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import type { components } from '../packages/api-client/src/types.js'
import { read } from './catalog-fixture.js'
import { runFixtureSql } from './fixture.js'

type Snapshot = components['schemas']['AuctionSnapshot']

// Двигаем часы тестового события, не подменяя переходы состояний планировщика.
export const startNowSql = `
  UPDATE auctions.auction_events
  SET details = jsonb_set(details, '{startsAt}', to_jsonb(now() - interval '1 second'))
  WHERE id = :'id';
  UPDATE auctions.settlement_jobs SET due_at = now() WHERE auction_id = :'id';
`

export function startNow(auctionId: string) {
  runFixtureSql('BEGIN;' + startNowSql + 'COMMIT;', 'id', auctionId)
}

export function endNow(lotId: string) {
  const updated = runFixtureSql(
    `WITH expired AS (
       UPDATE auctions.lots SET opened_at = now() - interval '90 seconds', ends_at = now()
       WHERE id = :'id' AND status = 'open' RETURNING auction_id, id, ends_at
     )
     UPDATE auctions.settlement_jobs j SET lot_id = e.id, due_at = e.ends_at
     FROM expired e WHERE j.auction_id = e.auction_id RETURNING j.lot_id;`,
    'id',
    lotId,
  )

  assert.equal(updated, lotId)
}

export async function waitForAuction(
  path: string,
  status: Snapshot['status'],
  activeLotId?: string,
) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const snapshot = await read<Snapshot>(path + '/snapshot')

    if (
      snapshot.status === status &&
      (!activeLotId || snapshot.activeLot?.lotId === activeLotId)
    ) {
      return snapshot
    }

    await delay(100)
  }

  assert.fail('Timed out waiting for ' + path + ' to become ' + status)
}
