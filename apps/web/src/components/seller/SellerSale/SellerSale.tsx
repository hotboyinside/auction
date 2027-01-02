'use client'

import { LotPhoto } from '../../catalog/LotPhoto'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { DateTime } from '../../ui/DateTime'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import { ShipmentForm, type ShipmentFormProps } from '../ShipmentForm'
import { PayoutBreakdown } from '../PayoutBreakdown'
import styles from './SellerSale.module.scss'

export type SellerSaleProps = ShipmentFormProps & {
  title: string
  photo: string | null
  onHelp: (orderId: string) => void
  onAddEvidence: (claimId: string) => void
}

const payment = {
  unpaid: 'Ожидает оплаты',
  in_progress: 'Покупатель оплачивает заказ',
  reconciling: 'Проверяем оплату',
  paid: 'Оплата подтверждена',
}

const refunds = {
  none: null,
  requested: 'Запрошен возврат денег',
  processing: 'Возврат в обработке',
  reconciling: 'Проверяем возврат денег',
  failed: 'Возврат не прошёл',
  succeeded: 'Возврат покупателю подтверждён',
}

export function SellerSale({
  title,
  photo,
  onAddEvidence,
  onHelp,
  ...props
}: SellerSaleProps) {
  const { seller, timeZone } = props
  const { order, actions, claimNextStep } = seller
  const { openClaimId, status, paymentStatus, refundStatus } = order
  const refund = refunds[refundStatus]
  const isClosed = status === 'cancelled' || status === 'cancelling'
  const isRefunded = refundStatus === 'succeeded'
  const paymentLabel = isRefunded ? refunds.succeeded : payment[paymentStatus]
  const cancellationLabel =
    status === 'cancelled' ? 'Заказ отменён' : 'Отменяем заказ'

  return (
    <div className={styles.sale}>
      <Panel className={styles.heading}>
        <div className={styles.item}>
          <LotPhoto className={styles.image} src={photo} alt={title} />
          <div>
            <strong role="status">
              {isClosed ? cancellationLabel : paymentLabel}
            </strong>
            <h2>{title}</h2>
            Цена лота · <Money amountMinor={order.lotPriceMinor} />
          </div>
        </div>
        {!isRefunded && status === 'awaiting_payment' && (
          <p>
            Срок оплаты до <DateTime timeZone={timeZone} value={order.payBy} />
          </p>
        )}
        {refund && (!isRefunded || isClosed) && <Alert>{refund}</Alert>}
        {claimNextStep && (
          <Alert title="По заказу открыта претензия" tone="warning">
            {claimNextStep}
          </Alert>
        )}
        {openClaimId && actions.includes('submit_claim_evidence') && (
          <Button onClick={() => onAddEvidence(openClaimId)}>
            Добавить материалы
          </Button>
        )}
      </Panel>
      {(!isClosed || props.onReloadConflict) && <ShipmentForm {...props} />}
      <PayoutBreakdown seller={seller} timeZone={timeZone} />
      {actions.includes('contact_support') && (
        <Button variant="secondary" onClick={() => onHelp(order.id)}>
          Нужна помощь
        </Button>
      )}
    </div>
  )
}
