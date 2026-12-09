'use client'

import type { AuctionSnapshot } from '@auction/api-client'
import { useAuctionStream } from '../hooks/useAuctionStream'

const rubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
})

export function FoundationSnapshot({
  auctionId,
  initial,
}: {
  auctionId: string
  initial?: AuctionSnapshot
}) {
  const { snapshot, status, shouldShowRecovery } = useAuctionStream(
    auctionId,
    initial,
  )

  if (!snapshot) {
    return <p role="status">Снимок тестового лота временно недоступен.</p>
  }

  const price = snapshot.activeLot?.currentPriceMinor
  const isStale = status === 'stale'

  return (
    <section className="panel" data-theme="dark" aria-labelledby="sample-title">
      <h2 id="sample-title">Тестовый лот</h2>
      <p>Текущая цена: {price == null ? '—' : rubles.format(price / 100)}</p>
      <p>
        Версия снимка: <output>{snapshot.auctionVersion}</output>
      </p>
      <div className="auction-notice" role="status" aria-atomic="true">
        {isStale && (
          <p className="auction-notice__message auction-notice__message--warning">
            Связь с аукционом прервалась. Цена и таймер могут быть неактуальны.
          </p>
        )}
        {shouldShowRecovery && (
          <p className="auction-notice__message auction-notice__message--success">
            Связь восстановлена
          </p>
        )}
      </div>
    </section>
  )
}
