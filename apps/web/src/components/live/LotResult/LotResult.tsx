import { PublicReason } from '../../catalog/utils/presentation'
import type { LotLiveState } from '../../catalog/utils/types'
import { Button } from '../../ui/Button'
import { DateTime } from '../../ui/DateTime'
import { Link } from '../../ui/Link'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import { matchesLot } from '../utils/presentation'
import type { Participation, PublicOutcome } from '../utils/types'
import styles from './LotResult.module.scss'

export type LotResultProps = {
  live: LotLiveState
  participation: Participation | null
  auctionUrl: string
  timeZone: string
  isRefreshing?: boolean
  onRefresh: () => void
  onOpenOrder: (id: string) => void
}

function resultTitle(
  status: PublicOutcome['status'],
  myStatus?: Participation['myStatus'],
) {
  if (status === 'unsold') {
    return 'Лот не продан'
  }

  if (status === 'cancelled') {
    return 'Торги за лот отменены'
  }

  if (myStatus === 'won') {
    return 'Вы выиграли'
  }

  if (myStatus === 'lost') {
    return 'Лот выиграл другой участник'
  }

  return 'Лот продан'
}

export function LotResult({
  live,
  participation: personal,
  auctionUrl,
  timeZone,
  isRefreshing,
  onRefresh,
  onOpenOrder,
}: LotResultProps) {
  const { outcome } = live

  if (!outcome || live.status !== outcome.status) {
    return null
  }

  // Публичный итог может прийти до личного статуса или уже для другого лота.
  const participation = matchesLot(personal, live) ? personal : null
  const { status, finalPriceMinor } = outcome
  const winner =
    status === 'sold' && participation?.myStatus === 'won'
      ? participation
      : null

  const isOrderUnavailable =
    winner?.orderAvailability === 'temporarily_unavailable'

  const orderId =
    (winner?.orderAvailability === 'available' || isOrderUnavailable) &&
    winner.actions.includes('open_order')
      ? winner.orderId
      : null

  const canRefreshOrder = isOrderUnavailable || !orderId
  const delivery =
    winner?.lockedDelivery?.lotId === live.lotId ? winner.lockedDelivery : null

  const isPreparing = winner?.orderAvailability === 'preparing'

  return (
    <Panel className={styles.result}>
      <div role="status">
        <h2>{resultTitle(status, participation?.myStatus)}</h2>
        {status === 'sold' && (
          <div className={styles.price}>
            Итоговая ставка
            <Money amountMinor={finalPriceMinor} />
          </div>
        )}
        {status === 'unsold' && (
          <p>Ни одной ставки не принято. Оплачивать ничего не нужно</p>
        )}
        {status === 'cancelled' && (
          <p>
            <PublicReason {...outcome} /> Оплачивать ничего не нужно
          </p>
        )}
        {status === 'sold' && participation?.myStatus === 'lost' && (
          <p>
            Оплачивать ничего не нужно. Посмотрите другие лоты этой подборки
          </p>
        )}
        {winner && canRefreshOrder && (
          <strong>
            {isPreparing ? 'Готовим заказ' : 'Заказ временно недоступен'}
          </strong>
        )}
      </div>
      {winner && (
        <>
          {delivery && (
            <p>
              Доставка · <Money amountMinor={delivery.priceMinor} />
              <br />
              ПВЗ · {delivery.pickupPoint.city}, {delivery.pickupPoint.address}
            </p>
          )}
          {winner.payBy && (
            <p>
              Срок оплаты до{' '}
              <DateTime value={winner.payBy} timeZone={timeZone} />
            </p>
          )}
          {orderId && (
            <Button onClick={() => onOpenOrder(orderId)}>Открыть заказ</Button>
          )}
          {canRefreshOrder && (
            <Button
              variant="secondary"
              isLoading={isRefreshing}
              loadingLabel="Проверяем заказ"
              onClick={() => onRefresh()}
            >
              Проверить заказ
            </Button>
          )}
        </>
      )}
      <Link href={auctionUrl}>Вернуться к подборке</Link>
    </Panel>
  )
}
