import type { BuyerOrder, Cancellation, Claim, PaymentAttempt } from './types'

type PaymentInput = {
  buyer: BuyerOrder
  nowMs: number
  attempt?: PaymentAttempt
  hasUnknownPayment?: boolean
}

type DeliveryInput = {
  buyer: BuyerOrder
  nowMs: number
  claim?: Claim
  cancellation?: Cancellation
}

const orderTitles = {
  awaiting_payment: 'Ожидает оплаты',
  paid: 'Заказ оплачен',
  completed: 'Заказ завершён',
  cancelling: 'Проверяем отмену',
  cancelled: 'Заказ отменён',
}

function paymentFailureMessage(attempt: PaymentAttempt) {
  switch (attempt.status) {
    case 'expired':
      return 'Срок попытки истёк'
    case 'cancelled':
      return 'Платёж отменён'
    case 'failed':
      if (attempt.failure?.code === 'DECLINED') {
        return 'Платёж отклонён'
      }

      if (attempt.failure?.code === 'PROVIDER_UNAVAILABLE') {
        return 'Платёж не прошёл. Сервис оплаты недоступен'
      }

      return 'Платёж не прошёл'
    default:
      return null
  }
}

export function selectPaymentState({
  buyer,
  attempt,
  nowMs,
  hasUnknownPayment,
}: PaymentInput) {
  const { order, lastPaymentAttemptId } = buyer
  const isExpired = nowMs >= Date.parse(order.payBy)
  const isAwaiting =
    order.status === 'awaiting_payment' && order.paymentStatus !== 'paid'

  // Ответ по предыдущему заказу не влияет на действия в текущем.
  const related = attempt?.orderId === order.id ? attempt : undefined
  const current =
    related &&
    related.id === lastPaymentAttemptId &&
    related.amountMinor === order.totalMinor &&
    related.currency === order.currency
      ? related
      : undefined

  const hasFailed =
    current?.status === 'failed' ||
    current?.status === 'expired' ||
    current?.status === 'cancelled'

  const isChecking =
    isAwaiting &&
    Boolean(
      hasUnknownPayment ||
      order.paymentStatus !== 'unpaid' ||
      ((lastPaymentAttemptId || related) && !hasFailed),
    )

  const canUseCheckout =
    isAwaiting &&
    !isExpired &&
    !order.fulfillmentHold &&
    order.refundStatus === 'none' &&
    !order.openClaimId

  const canStart = canUseCheckout && !isChecking
  const canContinue =
    canUseCheckout &&
    isChecking &&
    !hasUnknownPayment &&
    order.paymentStatus === 'in_progress' &&
    buyer.actions.includes('check_payment') &&
    current?.status === 'requires_action'

  const action =
    canContinue &&
    nowMs < Date.parse(current.action.expiresAt) &&
    current.action.url.startsWith('https://')
      ? current.action
      : null

  let title = orderTitles[order.status]

  if (isChecking) {
    title = 'Проверяем оплату'

    if (action) {
      title = 'Подтвердите оплату'
    } else if (
      !isExpired &&
      !hasUnknownPayment &&
      order.paymentStatus === 'in_progress' &&
      current?.status === 'preparing'
    ) {
      title = 'Готовим форму оплаты'
    }
  } else if (isAwaiting && isExpired) {
    title = 'Срок оплаты истёк'
  }

  return {
    isAwaiting,
    isExpired,
    isChecking,
    canEdit: canStart && buyer.actions.includes('set_fulfillment_contact'),
    canPay:
      canStart && !!buyer.fulfillmentContact && buyer.actions.includes('pay'),
    // После потери ответа предыдущая попытка может уже не быть последней.
    // В остальных случаях читаем известную попытку, даже после отказа.
    attemptIdToCheck: hasUnknownPayment ? null : lastPaymentAttemptId,
    action,
    title,
    failure: hasFailed && !isChecking ? paymentFailureMessage(current) : null,
  }
}

function selectClaim(order: BuyerOrder['order'], claim?: Claim) {
  if (claim?.orderId !== order.id) {
    return null
  }

  const isResolved =
    claim.status === 'resolved_refund' || claim.status === 'resolved_no_refund'

  if (order.openClaimId === null) {
    return isResolved ? claim : null
  }

  return !isResolved && claim.id === order.openClaimId ? claim : null
}

function selectCancellation(
  order: BuyerOrder['order'],
  cancellation?: Cancellation,
) {
  if (cancellation?.orderId !== order.id) {
    return null
  }

  if (cancellation.status === 'pending_review') {
    return order.status === 'cancelling' && order.refundStatus === 'none'
      ? cancellation
      : null
  }

  return cancellation
}

export function selectDeliveryState({
  buyer,
  nowMs,
  claim,
  cancellation,
}: DeliveryInput) {
  const { actions, order } = buyer
  const { shipment, claimWindowEndsAt, openClaimId, refundStatus } = order
  const { status, deliveredAt } = shipment
  const isPaid = order.paymentStatus === 'paid'
  const isDelivered = status === 'delivered' && deliveredAt !== null
  const isExpired =
    claimWindowEndsAt !== null && nowMs >= Date.parse(claimWindowEndsAt)

  const relatedClaim = selectClaim(order, claim)
  const relatedCancellation = selectCancellation(order, cancellation)

  const hasPendingCancellation =
    relatedCancellation?.status === 'pending_review'

  const canRequest =
    isPaid && order.status === 'paid' && refundStatus === 'none' && !openClaimId

  const canCancel =
    canRequest &&
    actions.includes('request_cancellation') &&
    (status === 'awaiting_shipment' || status === 'reported')

  const canClaim = canRequest && !isExpired && actions.includes('open_claim')
  const evidenceClaimId =
    isPaid &&
    refundStatus === 'none' &&
    relatedClaim?.id === openClaimId &&
    relatedClaim.status === 'awaiting_evidence'
      ? relatedClaim.id
      : null

  return {
    isDelivered,
    isExpired,
    relatedClaim,
    relatedCancellation,
    hasPendingCancellation,
    canCancel,
    canClaim,
    evidenceClaimId,
    canContactSupport: actions.includes('contact_support'),
  }
}
