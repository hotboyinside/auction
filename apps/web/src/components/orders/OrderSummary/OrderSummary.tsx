'use client'

import { useState } from 'react'
import type { LotSummary } from '../../catalog/utils/types'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { DateTime } from '../../ui/DateTime'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import type {
  BuyerOrder,
  FulfillmentContact,
  PaymentAttempt,
} from '../utils/types'
import { selectPaymentState } from '../utils/order-state'
import { ContactForm } from './ContactForm'
import styles from './OrderSummary.module.scss'

export type OrderSummaryProps = {
  buyer: BuyerOrder
  lot?: Pick<LotSummary, 'id' | 'title' | 'position'>
  nowMs: number
  timeZone: string
  attempt?: PaymentAttempt
  pending?: 'contact' | 'payment' | 'check'
  error?: string
  hasUnknownPayment?: boolean
  onSaveContact: (input: FulfillmentContact) => void
  onPay: (orderId: string) => void
  onContinue: (action: NonNullable<PaymentAttempt['action']>) => void
  onCheck: (orderId: string, attemptId: string | null) => void
}

export function OrderSummary(props: OrderSummaryProps) {
  return <OrderReceipt key={props.buyer.order.id} {...props} />
}

function OrderReceipt(props: OrderSummaryProps) {
  const {
    buyer,
    lot,
    pending,
    error,
    timeZone,
    onSaveContact,
    onPay,
    onCheck,
    onContinue,
  } = props

  const { order, fulfillmentContact: contact, deliveryPoint } = buyer

  const {
    isAwaiting,
    isExpired,
    isChecking,
    canEdit,
    canPay,
    attemptIdToCheck,
    action,
    title,
    failure,
  } = selectPaymentState(props)

  const [editingVersion, setEditingVersion] = useState<number>()
  const isEditing = canEdit && (!contact || editingVersion === order.version)
  const isPending = Boolean(pending)

  return (
    <Panel className={styles.receipt}>
      <header>
        {lot?.id === order.lotId && (
          <p>
            Лот № {lot.position} · {lot.title}
          </p>
        )}
        <h2 aria-live="polite">{title}</h2>
      </header>
      <dl>
        <div>
          <dt>Итоговая ставка</dt>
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
        <div className={styles.total}>
          <dt>Итого</dt>
          <dd>
            <Money amountMinor={order.totalMinor} />
          </dd>
        </div>
      </dl>
      {isAwaiting && (
        <div>
          <strong>
            Срок оплаты до <DateTime value={order.payBy} timeZone={timeZone} />
          </strong>
          <p>72 часа с момента подведения итогов торгов</p>
        </div>
      )}
      {order.paymentStatus === 'paid' && order.paidAt && (
        <p>
          Оплата подтверждена ·{' '}
          <DateTime value={order.paidAt} timeZone={timeZone} />
        </p>
      )}
      <div>
        <strong>Пункт выдачи</strong>
        <p>
          {deliveryPoint.city}, {deliveryPoint.address}
        </p>
      </div>
      {contact && !isEditing && (
        <p>
          Получатель · {contact.recipientName}
          {contact.recipientPhone && ' · ' + contact.recipientPhone}
        </p>
      )}
      {isAwaiting && failure && <Alert tone="danger">{failure}</Alert>}
      {isEditing && (
        <ContactForm
          contact={contact}
          isPending={isPending}
          error={error}
          onSave={onSaveContact}
          onCancel={() => setEditingVersion(undefined)}
        />
      )}
      {canEdit && !isEditing && (
        <Button
          variant="secondary"
          disabled={isPending}
          onClick={() => setEditingVersion(order.version)}
        >
          Изменить получателя
        </Button>
      )}
      {isChecking && !action && (
        <p>
          {isExpired
            ? 'Срок прошёл. Дождитесь результата начатой оплаты'
            : 'Дождитесь результата текущей попытки. Платить повторно не нужно'}
        </p>
      )}
      {error && !isEditing && <Alert tone="danger">{error}</Alert>}
      {canPay && !isEditing && (
        <Button
          isLoading={pending === 'payment'}
          loadingLabel="Готовим оплату"
          disabled={isPending}
          onClick={() => onPay(order.id)}
        >
          {failure ? 'Повторить оплату' : 'Оплатить'}{' '}
          <Money amountMinor={order.totalMinor} />
        </Button>
      )}
      {action && (
        <Button disabled={isPending} onClick={() => onContinue(action)}>
          Продолжить оплату
        </Button>
      )}
      {isChecking && (
        <Button
          variant="secondary"
          disabled={isPending}
          isLoading={pending === 'check'}
          loadingLabel="Проверяем"
          onClick={() => onCheck(order.id, attemptIdToCheck)}
        >
          Обновить статус
        </Button>
      )}
    </Panel>
  )
}
