'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import type { AuctionSnapshot } from '@auction/api-client'
import { auctionEventNames } from '@auction/api-client/sse-events'
import { apiRoutes } from '../constants/apiRoutes'
import { auctionStreamTiming } from '../constants/timing'

type StreamState = {
  auctionId: string
  snapshot?: AuctionSnapshot
  status: 'connecting' | 'synchronized' | 'stale'
  shouldShowRecovery: boolean
}

function initialState(
  auctionId: string,
  snapshot?: AuctionSnapshot,
): StreamState {
  return {
    auctionId,
    snapshot: snapshot?.auctionId === auctionId ? snapshot : undefined,
    status: 'connecting',
    shouldShowRecovery: false,
  }
}

function readSnapshot(
  data: string,
  auctionId: string,
  previous?: AuctionSnapshot,
) {
  try {
    const incoming = JSON.parse(data) as AuctionSnapshot | null

    if (
      !incoming ||
      incoming.auctionId !== auctionId ||
      !Number.isSafeInteger(incoming.auctionVersion) ||
      incoming.auctionVersion < 1 ||
      typeof incoming.serverNow !== 'string' ||
      !Number.isFinite(Date.parse(incoming.serverNow)) ||
      (incoming.activeLot !== null &&
        incoming.activeLot?.currentPriceMinor !== null &&
        !Number.isSafeInteger(incoming.activeLot?.currentPriceMinor))
    ) {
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
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined
    let retryDelayMs: number = auctionStreamTiming.initialRetryDelayMs

    function publish(update: Partial<StreamState>) {
      current = { ...current, ...update }
      setState(current)
    }

    function markStale() {
      clearTimeout(recoveryTimer)

      if (current.status !== 'stale') {
        publish({ status: 'stale', shouldShowRecovery: false })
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

        const recovered = current.status === 'stale'
        publish({
          snapshot,
          status: 'synchronized',
          shouldShowRecovery: recovered || current.shouldShowRecovery,
        })
        retryDelayMs = auctionStreamTiming.initialRetryDelayMs
        watchFreshness()

        if (recovered) {
          recoveryTimer = setTimeout(
            () => publish({ shouldShowRecovery: false }),
            auctionStreamTiming.recoveryNoticeMs,
          )
        }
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
      clearTimeout(recoveryTimer)
    }
  }, [auctionId])

  return state.auctionId === auctionId
    ? state
    : initialState(auctionId, initialSnapshot)
}
