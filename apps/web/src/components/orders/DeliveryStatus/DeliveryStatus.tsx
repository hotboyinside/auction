import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { DateTime } from '../../ui/DateTime'
import { Panel } from '../../ui/Panel'
import { selectDeliveryState } from '../utils/order-state'
import type { BuyerOrder, Claim, Cancellation } from '../utils/types'
import styles from './DeliveryStatus.module.scss'

export type DeliveryStatusProps = {
  buyer: BuyerOrder
  nowMs: number
  timeZone: string
  claim?: Claim
  cancellation?: Cancellation
  onRequestCancellation: () => void
  onOpenClaim: () => void
  onAddEvidence: (claimId: string) => void
  onHelp: () => void
}

const shipmentTitles = {
  waiting_payment: 'Ждём оплату',
  awaiting_shipment: 'Ждём отправку',
  reported: 'Проверяем передачу перевозчику',
  in_transit: 'Посылка в пути',
  delayed: 'Посылка задерживается',
  delivered: 'Посылка выдана',
  lost: 'Посылка потеряна',
  returning: 'Посылка возвращается продавцу',
  returned: 'Посылка вернулась продавцу',
}

const claimTitles = {
  open: 'Рассматриваем претензию',
  awaiting_evidence: 'Нужны дополнительные материалы',
  awaiting_return: 'Ждём возврат товара',
  resolved_refund: 'Возврат денег одобрен',
  resolved_no_refund: 'Претензия закрыта без возврата денег',
}

const cancellationTitles = {
  pending_review: 'Проверяем запрос на отмену',
  accepted: 'Отмена одобрена',
  rejected: 'В отмене отказано',
}

const refundTitles = {
  none: null,
  requested: 'Возврат денег запрошен',
  processing: 'Возвращаем деньги',
  reconciling: 'Проверяем возврат денег',
  succeeded: 'Деньги возвращены',
  failed: 'Возврат денег не прошёл',
}

export function DeliveryStatus({
  buyer,
  nowMs,
  timeZone,
  claim,
  cancellation,
  onRequestCancellation,
  onOpenClaim,
  onAddEvidence,
  onHelp,
}: DeliveryStatusProps) {
  const { shipment, claimWindowEndsAt, openClaimId, refundStatus } = buyer.order
  const { status, carrierName, trackingNumber, deliveredAt, shipBy } = shipment
  const {
    isDelivered,
    isExpired,
    relatedClaim,
    relatedCancellation,
    hasPendingCancellation,
    canCancel,
    canClaim,
    evidenceClaimId,
    canContactSupport,
  } = selectDeliveryState({ buyer, nowMs, claim, cancellation })

  const refund = refundTitles[refundStatus]

  return (
    <Panel className={styles.delivery}>
      <h2>{shipmentTitles[status]}</h2>
      {shipBy && (status === 'awaiting_shipment' || status === 'reported') && (
        <p>
          Срок отправки до <DateTime value={shipBy} timeZone={timeZone} />
        </p>
      )}
      {trackingNumber && (
        <div className={styles.tracking}>
          <span>{carrierName && carrierName + ' · '}Трек-номер</span>
          <strong>{trackingNumber}</strong>
        </div>
      )}
      {isDelivered && (
        <p>
          Дата выдачи · <DateTime value={deliveredAt} timeZone={timeZone} />
        </p>
      )}
      {isDelivered && claimWindowEndsAt && (
        <div>
          <strong>
            Срок претензии до{' '}
            <DateTime value={claimWindowEndsAt} timeZone={timeZone} />
          </strong>
          <p>
            {isExpired
              ? 'Срок прошёл. Если нужна помощь, напишите в поддержку'
              : '72 часа с момента выдачи посылки'}
          </p>
        </div>
      )}
      {(status === 'delayed' || status === 'lost') && !refund && (
        <Alert tone="warning">
          Выплата продавцу приостановлена. Поддержка сообщит, что делать дальше
        </Alert>
      )}
      {(status === 'returning' || status === 'returned') && !refund && (
        <p>
          Поддержка проверит возврат посылки и сообщит условия возврата денег
        </p>
      )}
      {relatedCancellation && (
        <Alert title={cancellationTitles[relatedCancellation.status]}>
          {relatedCancellation.resolution ||
            (hasPendingCancellation &&
              'Уточняем, принял ли перевозчик посылку')}
        </Alert>
      )}
      {relatedClaim && (
        <Alert title={claimTitles[relatedClaim.status]}>
          {relatedClaim.resolution || relatedClaim.message}
        </Alert>
      )}
      {openClaimId && !relatedClaim && <p>По заказу открыта претензия</p>}
      {refund && (
        <Alert tone={refundStatus === 'succeeded' ? 'success' : 'neutral'}>
          {refund}
        </Alert>
      )}
      {evidenceClaimId && (
        <Button onClick={() => onAddEvidence(evidenceClaimId)}>
          Добавить материалы
        </Button>
      )}
      {canClaim && (
        <Button variant="secondary" onClick={onOpenClaim}>
          Сообщить о проблеме
        </Button>
      )}
      {canCancel && (
        <Button variant="secondary" onClick={onRequestCancellation}>
          Запросить отмену
        </Button>
      )}
      {canContactSupport && (
        <Button variant="secondary" onClick={onHelp}>
          Нужна помощь
        </Button>
      )}
    </Panel>
  )
}
