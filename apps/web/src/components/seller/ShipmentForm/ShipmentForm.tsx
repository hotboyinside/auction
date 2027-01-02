'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { useSaveFocus } from '../../../hooks/useSaveFocus'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { DateTime } from '../../ui/DateTime'
import { Input } from '../../ui/Input'
import { Panel } from '../../ui/Panel'
import type { SellerOrder, ShipmentInput, WriteState } from '../utils/types'
import { shipmentSchema, type ShipmentValues } from './ShipmentForm.schema'
import styles from './ShipmentForm.module.scss'

export type ShipmentFormProps = WriteState & {
  seller: SellerOrder
  timeZone: string
  onReport: (input: ShipmentInput, version: number) => void
}

const titles = {
  waiting_payment: 'Ждём оплату',
  awaiting_shipment: 'Передайте посылку перевозчику',
  reported: 'Ждём подтверждения приёма',
  in_transit: 'Посылка в пути',
  delivered: 'Посылка выдана',
  delayed: 'Посылка задерживается',
  lost: 'Посылка потеряна',
  returning: 'Посылка возвращается',
  returned: 'Посылка вернулась',
}

function Tracking({ seller, isPending, error, onReport }: ShipmentFormProps) {
  const {
    version,
    shipment: { trackingNumber },
  } = seller.order

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<ShipmentValues>({
    resolver: zodResolver(shipmentSchema),
    defaultValues: { trackingNumber: trackingNumber ?? '' },
  })

  const value = useWatch({ control, name: 'trackingNumber' })
  const isUnchanged = value.trim() === trackingNumber

  function report(input: ShipmentInput) {
    if (!isPending && !isUnchanged) {
      onReport(input, version)
    }
  }

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit(report)}>
      <Input
        label="Трек-номер"
        hint="Приём посылки подтвердит перевозчик"
        autoComplete="off"
        {...register('trackingNumber')}
        disabled={isPending}
        error={errors.trackingNumber?.message}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" disabled={isUnchanged} isLoading={isPending}>
        {trackingNumber ? 'Изменить трек' : 'Сохранить трек'}
      </Button>
    </form>
  )
}

export function ShipmentForm(props: ShipmentFormProps) {
  const { seller, timeZone, onReloadConflict, isPending } = props
  const { order, dispatch, actions } = seller
  const { status, carrierName, trackingNumber, shipBy, deliveredAt } =
    order.shipment

  const { target, requestFocus } = useSaveFocus<HTMLHeadingElement>(
    order,
    !!isPending,
    !!props.error || !!onReloadConflict,
  )

  if (onReloadConflict) {
    return (
      <Panel className={styles.shipment}>
        <Alert tone="warning" title="Заказ изменился">
          Обновите заказ перед отправкой посылки или изменением трека
        </Alert>
        {props.error && <Alert tone="danger">{props.error}</Alert>}
        <Button
          isLoading={isPending}
          loadingLabel="Обновляем"
          onClick={() => onReloadConflict()}
        >
          Обновить заказ
        </Button>
      </Panel>
    )
  }

  const isBeforeHandoff =
    status === 'awaiting_shipment' || status === 'reported'

  const isPaid =
    order.paymentStatus === 'paid' &&
    !!order.paidAt &&
    (order.status === 'paid' || order.status === 'completed')

  const canShip =
    isPaid &&
    order.status === 'paid' &&
    isBeforeHandoff &&
    !order.fulfillmentHold &&
    order.refundStatus === 'none' &&
    actions.includes('report_shipment')

  if (!isPaid) {
    return (
      <Alert tone="warning">
        Не отправляйте посылку. Отправка доступна только по оплаченному заказу
      </Alert>
    )
  }

  return (
    <Panel className={styles.shipment}>
      <h2 ref={target} tabIndex={-1}>
        {!canShip && isBeforeHandoff
          ? 'Отправка приостановлена'
          : titles[status]}
      </h2>
      {isBeforeHandoff && shipBy && (
        <p>
          Срок отправки до <DateTime timeZone={timeZone} value={shipBy} />
        </p>
      )}
      {canShip && dispatch && (
        <div className={styles.label}>
          <strong>ПВЗ · {dispatch.point.city}</strong>
          <span>{dispatch.point.address}</span>
          <span>{dispatch.recipientName}</span>
          {dispatch.recipientPhone && <span>{dispatch.recipientPhone}</span>}
        </div>
      )}
      {trackingNumber && (
        <p>
          {carrierName && carrierName + ' · '}Трек-номер{' '}
          <strong>{trackingNumber}</strong>
        </p>
      )}
      {status === 'delivered' && (
        <p>
          Выдача · <DateTime timeZone={timeZone} value={deliveredAt} />
        </p>
      )}
      {isBeforeHandoff && !canShip && (
        <Alert tone="warning">
          Не отправляйте посылку до уточнения статуса заказа
        </Alert>
      )}
      {!isBeforeHandoff && trackingNumber && (
        <p>
          Для изменения трека обратитесь в поддержку. Редактор сверит данные с
          перевозчиком
        </p>
      )}
      {(status === 'delayed' || status === 'lost') && (
        <Alert tone="warning">
          Свяжитесь с перевозчиком и сообщите результат поддержке
        </Alert>
      )}
      {canShip && (
        <Tracking
          key={order.id + '-' + order.version}
          {...props}
          onReport={(input, version) => {
            requestFocus()
            props.onReport(input, version)
          }}
        />
      )}
    </Panel>
  )
}
