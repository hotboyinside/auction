'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import type { AuctionSnapshot } from '@auction/api-client'
import { auctionEventNames } from '@auction/api-client/sse-events'
import { apiRoutes } from '../constants/apiRoutes'

const freshnessTimeoutMs = 25_000
const recoveryNoticeMs = 4_000
const initialRetryDelayMs = 2_000
const maxRetryDelayMs = 30_000

type StreamState = {
  auctionId: string
  snapshot?: AuctionSnapshot
  status: 'connecting' | 'synchronized' | 'stale'
  showRecovery: boolean
}

function initialState(
  auctionId: string,
  snapshot?: AuctionSnapshot,
): StreamState {
  return {
    auctionId,
    snapshot: snapshot?.auctionId === auctionId ? snapshot : undefined,
    status: 'connecting',
    showRecovery: false,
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
    let retryDelayMs = initialRetryDelayMs

    function publish(update: Partial<StreamState>) {
      current = { ...current, ...update }
      setState(current)
    }

    function markStale() {
      clearTimeout(recoveryTimer)

      if (current.status !== 'stale') {
        publish({ status: 'stale', showRecovery: false })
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
      }, freshnessTimeoutMs)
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
          showRecovery: recovered || current.showRecovery,
        })
        retryDelayMs = initialRetryDelayMs
        watchFreshness()

        if (recovered) {
          recoveryTimer = setTimeout(
            () => publish({ showRecovery: false }),
            recoveryNoticeMs,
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
          retryDelayMs = Math.min(retryDelayMs * 2, maxRetryDelayMs)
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
