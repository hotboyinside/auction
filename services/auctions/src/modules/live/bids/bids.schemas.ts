import type { components } from '@auction/api-client'
import {
  id,
  version,
  dateTime,
  lotState,
} from '../../../utils/auction-schemas.js'

export type BidIntent = components['schemas']['BidIntent']
export type BidResponse = components['schemas']['BidResponse']
export type BidRejectionCode = components['schemas']['BidRejectionCode']
export type BidParams = { lotId: string; bidRequestId: string }

const amountMinor = {
  type: 'integer',
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER,
} as const

export const bidParams = {
  type: 'object',
  properties: { lotId: id, bidRequestId: id },
  required: ['lotId', 'bidRequestId'],
  additionalProperties: false,
} as const

export const bidIntent = {
  type: 'object',
  properties: { amountMinor, deliveryQuoteId: id },
  required: ['amountMinor', 'deliveryQuoteId'],
  additionalProperties: false,
} as const

const reasons = [
  'PRICE_CHANGED',
  'LOT_NOT_OPEN',
  'BID_DEADLINE_PASSED',
  'AUCTION_PAUSED',
  'BIDDER_BLOCKED',
  'DELIVERY_QUOTE_INVALID',
  'SELLER_CANNOT_BID',
] as const satisfies readonly BidRejectionCode[]

const decision = {
  type: 'object',
  properties: {
    id,
    lotId: id,
    amountMinor,
    decidedAt: dateTime,
    lotVersion: version,
    outcome: { type: 'string', enum: ['accepted', 'rejected'] },
    reason: { type: 'string', enum: reasons },
  },
  required: [
    'id',
    'lotId',
    'amountMinor',
    'decidedAt',
    'lotVersion',
    'outcome',
  ],
} as const

export const bidResponse = {
  type: 'object',
  properties: { decision, current: lotState, serverNow: dateTime },
  required: ['decision', 'current', 'serverNow'],
} as const
