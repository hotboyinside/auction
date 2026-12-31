'use client'

import { areBidAmountsValid } from '@auction/api-client/validation'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Money } from '../../ui/Money'
import { deliveryTime } from '../utils/delivery'
import type { DeliveryQuote, QuotedDelivery } from '../utils/types'
import styles from './ParticipationSummary.module.scss'

type AuctionRecovery =
  | { quote: QuotedDelivery; onRefreshAuction?: never }
  | { quote: DeliveryQuote; onRefreshAuction: () => void }

export type ParticipationSummaryProps = AuctionRecovery & {
  bidMinor: number
  bidStepMinor: number
  nowMs: number
  haveTermsChanged?: boolean
  isRefreshing?: boolean
  error?: string
  onRefreshQuote: () => void
  onChangePoint: () => void
  onConfirmTerms: (terms: { deliveryQuoteId: string; bidMinor: number }) => void
}

export function ParticipationSummary({
  quote,
  bidMinor,
  bidStepMinor,
  nowMs,
  haveTermsChanged,
  isRefreshing,
  error,
  onRefreshQuote,
  onRefreshAuction,
  onChangePoint,
  onConfirmTerms,
}: ParticipationSummaryProps) {
  const { pickupPoint, estimatedDays, priceMinor } = quote
  const isLocked = quote.status === 'locked'
  const isExpired =
    !isLocked && (!quote.expiresAt || nowMs >= Date.parse(quote.expiresAt))

  const canConfirm = areBidAmountsValid({
    amountMinor: bidMinor,
    bidStepMinor,
    deliveryPriceMinor: priceMinor,
  })

  const total = canConfirm ? bidMinor + priceMinor : null
  const needsRefresh = isExpired || isRefreshing || Boolean(error)
  const isAuctionStale = isLocked && needsRefresh

  return (
    <div className={styles.summary}>
      <div className={styles.address}>
        <strong>
          {pickupPoint.city}, {pickupPoint.address}
        </strong>
        <span>Ориентировочно {deliveryTime(estimatedDays)} после отправки</span>
      </div>
      {isLocked && (
        <Alert tone="success">
          Первая ставка принята. Пункт и стоимость доставки зафиксированы для
          этого лота.
        </Alert>
      )}
      {isExpired && (
        <Alert tone="warning" title="Расчёт доставки устарел">
          Обновите условия перед ставкой.
        </Alert>
      )}
      {!needsRefresh && haveTermsChanged && (
        <Alert tone="warning" title="Условия изменились">
          Проверьте новую сумму и подтвердите её, чтобы продолжить.
        </Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
      {isAuctionStale && (
        <small>Цена лота могла измениться. Доставка останется прежней</small>
      )}
      {(!needsRefresh || isLocked) && (
        <dl className={styles.breakdown}>
          <div>
            <dt>Ваша следующая ставка</dt>
            <dd>
              <Money amountMinor={bidMinor} />
            </dd>
          </div>
          <div>
            <dt>Доставка</dt>
            <dd>
              <Money amountMinor={priceMinor} />
            </dd>
          </div>
          {canConfirm && (
            <div className={styles.total}>
              <dt>При победе</dt>
              <dd>
                <Money amountMinor={total} />
              </dd>
            </div>
          )}
        </dl>
      )}
      {!needsRefresh && !canConfirm && (
        <Alert tone="danger">
          Превышен предел суммы ставки или доставки. Подтвердить условия нельзя.
        </Alert>
      )}
      {isAuctionStale && (
        <Button
          isLoading={isRefreshing}
          loadingLabel="Обновляем данные торгов"
          onClick={onRefreshAuction}
        >
          Обновить данные торгов
        </Button>
      )}
      {needsRefresh && !isLocked && (
        <Button
          isLoading={isRefreshing}
          loadingLabel="Обновляем"
          onClick={() => onRefreshQuote()}
        >
          Обновить расчёт
        </Button>
      )}
      {!needsRefresh && canConfirm && (
        <>
          <Button
            onClick={() =>
              onConfirmTerms({ deliveryQuoteId: quote.id, bidMinor })
            }
          >
            Подтвердить сумму · <Money amountMinor={total} />
          </Button>
          <small>Ставку нужно будет сделать отдельно</small>
        </>
      )}
      {!isLocked && (
        <Button
          variant="secondary"
          disabled={isRefreshing}
          onClick={() => onChangePoint()}
        >
          Изменить пункт выдачи
        </Button>
      )}
    </div>
  )
}
