import type { AuctionSnapshot } from '@auction/api-client'
import type { SnapshotUpdates } from './snapshot.updates.js'
import { snapshotTiming } from '../../constants/timing.js'

type SnapshotListener = {
  send: (snapshot: AuctionSnapshot) => void
  close: () => void
}

export function createSnapshotStreams(
  loadSnapshot: (auctionId: string) => Promise<AuctionSnapshot>,
  updates: Pick<SnapshotUpdates, 'subscribe'>,
) {
  function createGroup(auctionId: string) {
    const listeners = new Set<SnapshotListener>()
    let reading: Promise<AuctionSnapshot> | undefined
    let queued = false
    let closed = false

    function close() {
      if (closed) {
        return
      }

      closed = true
      clearInterval(timer)
      unsubscribeUpdates?.()
      groups.delete(auctionId)

      for (const listener of listeners) {
        listener.close()
      }

      listeners.clear()
    }

    async function finishRead(
      snapshotRead: Promise<AuctionSnapshot>,
      shouldBroadcast: boolean,
    ) {
      try {
        const snapshot = await snapshotRead

        if (shouldBroadcast) {
          for (const listener of listeners) {
            listener.send(snapshot)
          }
        }
      } catch {
        close()
      } finally {
        reading = undefined

        if (queued && !closed) {
          refresh()
        }
      }
    }

    function read(shouldBroadcast: boolean) {
      queued = false
      const snapshotRead = loadSnapshot(auctionId)
      reading = snapshotRead
      void finishRead(snapshotRead, shouldBroadcast)

      return snapshotRead
    }

    function refresh() {
      if (reading) {
        queued = true

        return
      }

      void read(true)
    }

    const unsubscribeUpdates = updates.subscribe({
      update: (id) => {
        if (id === auctionId) {
          refresh()
        }
      },
      close,
    })

    if (!unsubscribeUpdates) {
      return
    }

    const timer = setInterval(refresh, snapshotTiming.refreshIntervalMs)

    return {
      subscribe(listener: SnapshotListener) {
        listeners.add(listener)
        const initial = reading ?? read(false)

        return {
          initial,
          unsubscribe() {
            listeners.delete(listener)

            if (listeners.size === 0) {
              close()
            }
          },
        }
      },
    }
  }

  const groups = new Map<string, NonNullable<ReturnType<typeof createGroup>>>()

  return {
    subscribe(auctionId: string, listener: SnapshotListener) {
      let group = groups.get(auctionId)

      if (!group) {
        group = createGroup(auctionId)

        if (!group) {
          return
        }

        groups.set(auctionId, group)
      }

      return group.subscribe(listener)
    },
  }
}
