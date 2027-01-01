import type { components } from '@auction/api-client'
import {
  recipientNameField,
  recipientPhoneField,
} from '@auction/api-client/validation'

export type BuyerOrder = components['schemas']['BuyerOrder']
export type Order = components['schemas']['Order']
export type OrderView = components['schemas']['OrderView']
export type OrderPerspective = Exclude<OrderView['view'], 'editor'>
export type FulfillmentContact = components['schemas']['FulfillmentContact']
export type ListQuery = {
  perspective: OrderPerspective
  cursor?: string
  limit?: string
}
export type LookupInput = { outcomeId: string; buyerId: string }

const uuid = { type: 'string', format: 'uuid' } as const
const timestamp = { type: 'string', format: 'date-time' } as const
const empty = { type: 'null' } as const
const amount = {
  type: 'integer',
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER,
} as const

const text = { type: 'string' } as const

export const orderParams = {
  type: 'object',
  required: ['orderId'],
  properties: { orderId: uuid },
} as const

export const orderQuery = {
  type: 'object',
  additionalProperties: false,
  properties: {
    perspective: { type: 'string', enum: ['buyer', 'seller', 'editor'] },
  },
} as const

export const ordersQuery = {
  type: 'object',
  additionalProperties: false,
  required: ['perspective'],
  properties: {
    perspective: { type: 'string', enum: ['buyer', 'seller'] },
    cursor: { type: 'string', minLength: 1, maxLength: 512 },
    limit: { type: 'string', pattern: '^(?:[1-9]|[1-9][0-9]|100)$' },
  },
} as const

export const contactHeaders = {
  type: 'object',
  required: ['idempotency-key'],
  properties: {
    'idempotency-key': uuid,
    'if-match': { type: 'string', minLength: 1, maxLength: 128 },
  },
} as const

export const contactBody = {
  type: 'object',
  additionalProperties: false,
  required: ['recipientName'],
  properties: {
    recipientName: recipientNameField,
    recipientPhone: { anyOf: [recipientPhoneField, empty] },
  },
} as const

export const lookupBody = {
  type: 'object',
  additionalProperties: false,
  required: ['outcomeId', 'buyerId'],
  properties: { outcomeId: uuid, buyerId: uuid },
} as const

export const lookupResponse = {
  type: 'object',
  required: ['orderId', 'payBy'],
  properties: { orderId: uuid, payBy: timestamp },
} as const

const order = {
  type: 'object',
  required: [
    'id',
    'lotId',
    'auctionId',
    'version',
    'status',
    'paymentStatus',
    'currency',
    'lotPriceMinor',
    'deliveryMinor',
    'totalMinor',
    'finalizedAt',
    'payBy',
    'paidAt',
    'shipment',
    'claimWindowEndsAt',
    'payoutStatus',
    'refundStatus',
    'openClaimId',
    'fulfillmentHold',
  ],
  properties: {
    id: uuid,
    lotId: uuid,
    auctionId: uuid,
    version: { type: 'integer', minimum: 1 },
    status: text,
    paymentStatus: text,
    currency: { const: 'RUB' },
    lotPriceMinor: amount,
    deliveryMinor: amount,
    totalMinor: amount,
    finalizedAt: timestamp,
    payBy: timestamp,
    paidAt: empty,
    shipment: {
      type: 'object',
      required: [
        'status',
        'shipBy',
        'carrierName',
        'trackingNumber',
        'deliveredAt',
      ],
      properties: {
        status: text,
        shipBy: empty,
        carrierName: empty,
        trackingNumber: empty,
        deliveredAt: empty,
      },
    },
    claimWindowEndsAt: empty,
    payoutStatus: text,
    refundStatus: text,
    openClaimId: empty,
    fulfillmentHold: { type: 'boolean' },
  },
} as const

const actions = { type: 'array', items: text } as const

export const buyerOrder = {
  type: 'object',
  required: [
    'view',
    'order',
    'deliveryPoint',
    'fulfillmentContact',
    'lastPaymentAttemptId',
    'actions',
  ],
  properties: {
    view: { const: 'buyer' },
    order,
    deliveryPoint: {
      type: 'object',
      required: ['id', 'cityId', 'city', 'address'],
      properties: { id: uuid, cityId: uuid, city: text, address: text },
    },
    fulfillmentContact: { anyOf: [contactBody, empty] },
    lastPaymentAttemptId: empty,
    actions,
  },
} as const

const sellerOrder = {
  type: 'object',
  required: [
    'view',
    'order',
    'proceeds',
    'dispatch',
    'claimNextStep',
    'actions',
  ],
  properties: {
    view: { const: 'seller' },
    order,
    proceeds: empty,
    dispatch: empty,
    claimNextStep: empty,
    actions,
  },
} as const

const editorOrder = {
  type: 'object',
  required: [
    'view',
    'order',
    'buyerId',
    'sellerId',
    'lastPaymentAttemptId',
    'activeMoneyOperationId',
    'actions',
  ],
  properties: {
    view: { const: 'editor' },
    order,
    buyerId: uuid,
    sellerId: uuid,
    lastPaymentAttemptId: empty,
    activeMoneyOperationId: empty,
    actions,
  },
} as const

export const orderView = {
  anyOf: [buyerOrder, sellerOrder, editorOrder],
} as const

export const ordersPage = {
  type: 'object',
  required: ['data', 'pagination'],
  properties: {
    data: { type: 'array', items: { anyOf: [buyerOrder, sellerOrder] } },
    pagination: {
      type: 'object',
      required: ['nextCursor'],
      properties: { nextCursor: { type: ['string', 'null'] } },
    },
  },
} as const
