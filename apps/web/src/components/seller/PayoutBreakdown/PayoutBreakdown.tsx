import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { DateTime } from '../../ui/DateTime'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import type { SellerOrder } from '../utils/types'
import styles from './PayoutBreakdown.module.scss'

export type PayoutBreakdownProps = { seller: SellerOrder; timeZone: string }

const statuses = {
  not_due: ['Срок выплаты не наступил', 'neutral'],
  blocked: ['Выплата приостановлена', 'warning'],
  processing: ['Выплата в обработке', 'neutral'],
  reconciling: ['Проверяем выплату', 'warning'],
  failed: ['Выплата не прошла', 'danger'],
  succeeded: ['Выплата подтверждена', 'success'],
} as const

export function PayoutBreakdown({ seller, timeZone }: PayoutBreakdownProps) {
  const { order, proceeds } = seller
  const { payoutStatus, claimWindowEndsAt, refundStatus } = order
  const [label, tone] = statuses[payoutStatus]
  const isRefunded = refundStatus === 'succeeded'
  const isCancelledUnpaid =
    order.status === 'cancelled' &&
    order.paymentStatus === 'unpaid' &&
    refundStatus === 'none' &&
    (payoutStatus === 'not_due' || payoutStatus === 'blocked')

  if (isCancelledUnpaid) {
    return (
      <Panel className={styles.receipt}>
        <h2>Выплата продавцу</h2>
        <p role="status">Выплата не предусмотрена</p>
      </Panel>
    )
  }

  const isHistorical =
    isRefunded && (payoutStatus === 'blocked' || payoutStatus === 'not_due')

  const isPaidOut = payoutStatus === 'succeeded'
  const calculationLabel = isRefunded ? 'Итого до возврата' : 'После комиссии'
  const isWaiting =
    payoutStatus === 'not_due' &&
    refundStatus === 'none' &&
    order.paymentStatus === 'paid'

  return (
    <Panel className={styles.receipt}>
      <h2>Выплата продавцу</h2>
      {!isHistorical && (
        <div role="status">
          <Badge tone={tone}>{label}</Badge>
        </div>
      )}
      {isRefunded && (
        <p>
          {proceeds
            ? 'Первоначальный расчёт до возврата покупателю'
            : 'Возврат подтверждён. Данных о сумме выплаты нет'}
        </p>
      )}
      {proceeds && (
        <dl>
          <div>
            <dt>Цена лота</dt>
            <dd>
              <Money amountMinor={order.lotPriceMinor} />
            </dd>
          </div>
          <div>
            <dt>Доставка</dt>
            <dd>
              <Money amountMinor={order.deliveryMinor} />
            </dd>
          </div>
          <div>
            <dt>{isRefunded ? 'Сумма заказа' : 'Начислено'}</dt>
            <dd>
              <Money amountMinor={proceeds.grossMinor} />
            </dd>
          </div>
          <div>
            <dt>Комиссия площадки</dt>
            <dd>
              − <Money amountMinor={proceeds.platformCommissionMinor} />
            </dd>
          </div>
          <div className={styles.net}>
            <dt>{isPaidOut ? 'Выплачено' : calculationLabel}</dt>
            <dd>
              <Money amountMinor={proceeds.netMinor} />
            </dd>
          </div>
        </dl>
      )}
      {!proceeds && !isRefunded && (
        <p>Разбивка появится после расчёта начисления</p>
      )}
      {isWaiting && (
        <p>
          Деньги у платёжного сервиса. Выплата возможна через 72 часа после
          выдачи, если нет открытой претензии
        </p>
      )}
      {isWaiting && claimWindowEndsAt && (
        <p>
          Срок претензии до{' '}
          <DateTime value={claimWindowEndsAt} timeZone={timeZone} />
        </p>
      )}
      {!isRefunded && payoutStatus === 'blocked' && (
        <p>Дождитесь решения по заказу</p>
      )}
      {payoutStatus === 'reconciling' && (
        <Alert tone="warning">
          Сверяем результат с платёжным сервисом. Повторно запрашивать выплату
          не нужно
        </Alert>
      )}
      {payoutStatus === 'failed' && (
        <Alert tone="danger">Уточните причину в поддержке</Alert>
      )}
    </Panel>
  )
}
