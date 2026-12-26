'use client'

import type { AuctionSnapshot } from '@auction/api-client'
import { useAuctionStream } from '../hooks/useAuctionStream'
import { Money } from './ui/Money'
import { AuctionConnectionNotice } from './AuctionConnectionNotice'

export function FoundationSnapshot({
  auctionId,
  initial,
}: {
  auctionId: string
  initial?: AuctionSnapshot
}) {
  const { snapshot, status } = useAuctionStream(auctionId, initial)

  const price = snapshot?.activeLot?.currentPriceMinor

  return (
    <section className="panel" aria-labelledby="sample-title">
      <h2 id="sample-title">Тестовый лот</h2>
      <AuctionConnectionNotice
        key={auctionId}
        auctionId={auctionId}
        isStale={status === 'stale'}
      />
      {snapshot && (
        <>
          <p>
            Текущая цена: {price == null ? '—' : <Money amountMinor={price} />}
          </p>
          <p>
            Версия снимка: <output>{snapshot.auctionVersion}</output>
          </p>
        </>
      )}
      {!snapshot && status !== 'stale' && (
        <p role="status">Снимок тестового лота временно недоступен.</p>
      )}
    </section>
  )
}
