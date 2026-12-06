import assert from 'node:assert/strict'
import test from 'node:test'
import type { AuctionSnapshot } from '../../packages/api-client/src/types.js'
import { createSnapshotStreams } from '../../services/auctions/src/modules/foundation/snapshot.streams.js'
import type { SnapshotUpdates } from '../../services/auctions/src/modules/foundation/snapshot.updates.js'
import { auctionId } from '../fixture.js'

test('one auction shares reads, notifications and the refresh timer between its SSE subscribers', async (context) => {
  context.mock.timers.enable({ apis: ['setInterval'] })
  const updates = new Set<Parameters<SnapshotUpdates['subscribe']>[0]>()
  const reads: ((snapshot: AuctionSnapshot) => void)[] = []
  const streams = createSnapshotStreams(
    async () => new Promise<AuctionSnapshot>((resolve) => reads.push(resolve)),
    {
      subscribe(listener) {
        updates.add(listener)

        return () => updates.delete(listener)
      },
    },
  )

  const received = Array.from({ length: 3 }, () => [] as number[])
  const subscriptions = received.map((versions) => {
    const subscription = streams.subscribe(auctionId, {
      send: (snapshot) => versions.push(snapshot.auctionVersion),
      close: () => assert.fail('subscriber closed before unsubscribing'),
    })

    assert.ok(subscription)
    context.after(subscription.unsubscribe)

    return subscription
  })

  async function completeRead(index: number, version: number) {
    const resolve = reads[index]
    assert.ok(resolve)
    resolve({
      auctionId,
      auctionVersion: version,
      serverNow: '2026-12-10T16:00:00Z',
      status: 'live',
      activeLot: null,
      lastSettledLot: null,
      publicReason: null,
    })
    await new Promise<void>((complete) => setImmediate(complete))
  }

  function notify(id: string) {
    for (const listener of updates) {
      listener.update(id)
    }
  }

  assert.equal(updates.size, 1)
  assert.equal(reads.length, 1)
  await completeRead(0, 1)
  const initial = await Promise.all(subscriptions.map((sub) => sub.initial))
  assert.deepEqual(
    initial.map((snapshot) => snapshot.auctionVersion),
    [1, 1, 1],
  )

  notify('different-auction')
  assert.equal(reads.length, 1)
  notify(auctionId)
  assert.equal(reads.length, 2)
  notify(auctionId)
  notify(auctionId)
  assert.equal(reads.length, 2)
  await completeRead(1, 2)
  assert.equal(reads.length, 3)
  assert.deepEqual(received, [[2], [2], [2]])
  await completeRead(2, 4)
  assert.deepEqual(received, [
    [2, 4],
    [2, 4],
    [2, 4],
  ])

  context.mock.timers.tick(10_000)
  assert.equal(reads.length, 4)
  await completeRead(3, 4)

  for (const subscription of subscriptions) {
    subscription.unsubscribe()
  }

  assert.equal(updates.size, 0)
  context.mock.timers.tick(10_000)
  assert.equal(reads.length, 4)
})
