import { observedPrice } from '../../catalog/utils/presentation'
import type { LotLiveState } from '../../catalog/utils/types'
import { Money } from '../../ui/Money'
import { clockTime, remainingSeconds } from '../utils/presentation'
import type { BidState } from '../utils/types'
import styles from './LotMetrics.module.scss'

export type LotMetricsProps = {
  live: LotLiveState
  bid?: BidState
  startPriceMinor: number
  timeZone: string
  nowMs: number
  extensionWindowSeconds: number
  isStale: boolean
  hasExtended?: boolean
}

function countdown(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
}

export function LotMetrics({
  live,
  bid,
  nowMs,
  startPriceMinor,
  timeZone,
  extensionWindowSeconds,
  isStale,
  hasExtended,
}: LotMetricsProps) {
  const price = observedPrice(live) ?? {
    label: 'Стартовая цена',
    amountMinor: startPriceMinor,
  }

  const seconds = isStale ? null : remainingSeconds(live, nowMs, bid)
  const isUrgent = seconds !== null && seconds <= extensionWindowSeconds
  const hasNewerDecision =
    bid?.status === 'decided' &&
    bid.decision.lotId === live.lotId &&
    bid.decision.lotVersion > live.lotVersion

  const canShowNextBid =
    seconds !== null &&
    seconds > 0 &&
    live.nextBidMinor !== null &&
    !hasNewerDecision

  return (
    <div className={styles.metrics}>
      <dl className={styles.pair}>
        <div>
          <dt>{isStale ? 'Последняя цена' : price.label}</dt>
          <dd>
            <Money amountMinor={price.amountMinor} />
          </dd>
        </div>
        <div>
          <dt>Осталось</dt>
          <dd>
            <span
              role="timer"
              aria-label="До окончания торгов"
              data-urgent={isUrgent}
            >
              {seconds === null ? '—' : countdown(seconds)}
            </span>
          </dd>
        </div>
      </dl>
      {seconds !== null && live.endsAt && live.hardEndsAt && (
        <div className={styles.deadlines}>
          <span>
            До{' '}
            <time dateTime={live.endsAt}>
              {clockTime(live.endsAt, timeZone)}
            </time>
          </span>
          <span>
            Предел{' '}
            <time dateTime={live.hardEndsAt}>
              {clockTime(live.hardEndsAt, timeZone)}
            </time>
          </span>
        </div>
      )}
      {canShowNextBid && (
        <dl className={styles.nextBid}>
          <dt>Следующая ставка</dt>
          <dd>
            <Money amountMinor={live.nextBidMinor} />
          </dd>
        </dl>
      )}
      {seconds === 0 && <strong role="status">Ожидаем итог</strong>}
      {hasExtended && seconds !== null && seconds > 0 && (
        <strong role="status">Время торгов продлено</strong>
      )}
    </div>
  )
}
