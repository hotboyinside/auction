'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import type { AuctionSnapshot } from '@auction/api-client'
import { auctionEventNames } from '@auction/api-client/sse-events'
import { isValidAuctionSnapshot } from '../api/auctionSnapshot'
import { apiRoutes } from '../constants/apiRoutes'
import { auctionStreamTiming } from '../constants/timing'

type StreamState = {
  auctionId: string
  snapshot?: AuctionSnapshot
  status: 'connecting' | 'synchronized' | 'stale'
}

function initialState(
  auctionId: string,
  snapshot?: AuctionSnapshot,
): StreamState {
  return {
    auctionId,
    snapshot: isValidAuctionSnapshot(snapshot, auctionId)
      ? snapshot
      : undefined,
    status: 'connecting',
  }
}

function readSnapshot(
  data: string,
  auctionId: string,
  previous?: AuctionSnapshot,
) {
  try {
    const incoming: unknown = JSON.parse(data)

    if (!isValidAuctionSnapshot(incoming, auctionId)) {
      return
    }

    if (!previous || incoming.auctionVersion > previous.auctionVersion) {
      return incoming
    }

    if (
      incoming.auctionVersion === previous.auctionVersion &&
      Date.parse(incoming.serverNow) > Date.parse(previous.serverNow)
    ) {
      return { ...previous, serverNow: incoming.serverNow }
    }
  } catch {
    // Повреждённый кадр не подтверждает свежесть данных.
  }
}

export function useAuctionStream(
  auctionId: string,
  initialSnapshot?: AuctionSnapshot,
) {
  const [state, setState] = useState(() =>
    initialState(auctionId, initialSnapshot),
  )

  const getInitialSnapshot = useEffectEvent(() => initialSnapshot)

  useEffect(() => {
    let current = initialState(auctionId, getInitialSnapshot())
    let source: EventSource | undefined
    let freshnessTimer: ReturnType<typeof setTimeout> | undefined
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let retryDelayMs: number = auctionStreamTiming.initialRetryDelayMs

    function publish(update: Partial<StreamState>) {
      current = { ...current, ...update }
      setState(current)
    }

    function markStale() {
      if (current.status !== 'stale') {
        publish({ status: 'stale' })
      }
    }

    function closeSource() {
      clearTimeout(freshnessTimer)
      const closing = source
      source = undefined
      closing?.close()
    }

    function watchFreshness() {
      clearTimeout(freshnessTimer)
      freshnessTimer = setTimeout(() => {
        markStale()
        closeSource()
        connect()
      }, auctionStreamTiming.freshnessTimeoutMs)
    }

    function connect() {
      const stream = new EventSource(apiRoutes.auctions.stream(auctionId))
      source = stream
      watchFreshness()

      stream.addEventListener(auctionEventNames.snapshot, (event) => {
        if (source !== stream) {
          return
        }

        const snapshot = readSnapshot(event.data, auctionId, current.snapshot)

        if (!snapshot) {
          return
        }

        publish({ snapshot, status: 'synchronized' })
        retryDelayMs = auctionStreamTiming.initialRetryDelayMs
        watchFreshness()
      })

      stream.onerror = () => {
        if (source !== stream) {
          return
        }

        markStale()

        if (stream.readyState === EventSource.CLOSED) {
          closeSource()
          retryTimer = setTimeout(connect, retryDelayMs)
          retryDelayMs = Math.min(
            retryDelayMs * auctionStreamTiming.retryBackoffMultiplier,
            auctionStreamTiming.maxRetryDelayMs,
          )
        }
      }
    }

    connect()

    return () => {
      closeSource()
      clearTimeout(retryTimer)
    }
  }, [auctionId])

  return state.auctionId === auctionId
    ? state
    : initialState(auctionId, initialSnapshot)
}
