import { auction, consoleLot } from '../../catalog/utils/fixtures'
import { soldAfterRaise } from '../../live/utils/fixtures'
import { quote } from '../../participation/utils/fixtures'
import type { BuyerOrder, Claim, PaymentAttempt, SupportTicket } from './types'

export const timeZone = auction.timeZone
const { finalPriceMinor, finalizedAt } = soldAfterRaise.outcome
export const awaiting: BuyerOrder = {
  view: 'buyer',
  order: {
    id: '79f42c25-d95d-4395-a8bc-94d625ffb570',
    lotId: consoleLot.id,
    auctionId: auction.id,
    version: 1,
    status: 'awaiting_payment',
    paymentStatus: 'unpaid',
    currency: 'RUB',
    lotPriceMinor: finalPriceMinor,
    deliveryMinor: quote.priceMinor,
    totalMinor: finalPriceMinor + quote.priceMinor,
    finalizedAt,
    payBy: '2026-12-30T16:04:30Z',
    paidAt: null,
    shipment: {
      status: 'waiting_payment',
      carrierName: null,
      shipBy: null,
      deliveredAt: null,
      trackingNumber: null,
    },
    claimWindowEndsAt: null,
    payoutStatus: 'not_due',
    refundStatus: 'none',
    openClaimId: null,
    fulfillmentHold: false,
  },
  deliveryPoint: quote.pickupPoint,
  fulfillmentContact: null,
  lastPaymentAttemptId: null,
  actions: ['set_fulfillment_contact', 'contact_support'],
}
export const ready: BuyerOrder = {
  ...awaiting,
  order: { ...awaiting.order, version: 2 },
  fulfillmentContact: { recipientName: 'Анна Ветрова', recipientPhone: null },
  actions: ['set_fulfillment_contact', 'pay', 'contact_support'],
}

export const attempt = {
  id: '874c296f-b83c-4a44-99db-a72a0bb49ef8',
  orderId: ready.order.id,
  version: 2,
  createdAt: '2026-12-30T16:03:00Z',
  updatedAt: '2026-12-30T16:03:10Z',
  amountMinor: ready.order.totalMinor,
  currency: 'RUB',
  failure: null,
  status: 'reconciling',
  action: null,
} satisfies PaymentAttempt

export const checking: BuyerOrder = {
  ...ready,
  order: { ...ready.order, version: 3, paymentStatus: 'reconciling' },
  lastPaymentAttemptId: attempt.id,
  actions: ['check_payment', 'contact_support'],
}

export const paid: BuyerOrder = {
  ...checking,
  order: {
    ...checking.order,
    version: 4,
    status: 'paid',
    paymentStatus: 'paid',
    paidAt: '2026-12-30T16:05:00Z',
    shipment: {
      ...ready.order.shipment,
      status: 'awaiting_shipment',
      shipBy: '2027-01-13T16:05:00Z',
    },
  },
  actions: ['request_cancellation', 'open_claim', 'contact_support'],
}

export const delivered: BuyerOrder = {
  ...paid,
  order: {
    ...paid.order,
    version: 7,
    shipment: {
      ...paid.order.shipment,
      status: 'delivered',
      carrierName: 'Пример доставки',
      trackingNumber: 'PK-4056-8091',
      deliveredAt: '2027-01-15T12:05:00Z',
    },
    claimWindowEndsAt: '2027-01-18T12:05:00Z',
  },
  actions: ['open_claim', 'contact_support'],
}

export const claim: Claim = {
  id: 'da9110b8-897d-40e6-a58c-303b9d1c5f9a',
  orderId: paid.order.id,
  createdAt: '2027-01-15T14:00:00Z',
  version: 2,
  timely: true,
  status: 'awaiting_evidence',
  message: 'На корпусе трещина',
  resolution: 'Пришлите фото корпуса и упаковки',
  evidence: [],
}
export const ticket: SupportTicket = {
  id: '36c242b7-14fb-47d1-92e3-e85c3ba13b7d',
  status: 'open',
  createdAt: '2027-01-15T14:00:00Z',
  subject: 'Вопрос о доставке',
  reply: null,
}
