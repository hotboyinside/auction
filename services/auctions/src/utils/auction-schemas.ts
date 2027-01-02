import { auctionLimits } from '@auction/api-client/limits'
import { withdrawalReasonCodes } from '../constants/auction-reasons.js'
import {
  lotOutcomeStatuses,
  lotStatuses,
} from '@auction/api-client/lot-statuses'

export const id = {
  type: 'string',
  format: 'uuid',
  minLength: 36,
  maxLength: 36,
} as const

export const dateTime = { type: 'string', format: 'date-time' } as const
export const version = {
  type: 'integer',
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
} as const

export const publicReasonCode = {
  type: 'string',
  enum: Object.values(withdrawalReasonCodes),
} as const

export const nullableText = {
  type: ['string', 'null'],
  minLength: 1,
  maxLength: auctionLimits.maxPublicReasonLength,
} as const

const amount = {
  type: ['integer', 'null'],
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER,
} as const

const nullableDateTime = { anyOf: [dateTime, { type: 'null' }] } as const

const publicOutcome = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: lotOutcomeStatuses },
    finalizedAt: dateTime,
    finalPriceMinor: amount,
    publicReasonCode,
    publicReason: nullableText,
  },
  required: ['status', 'finalizedAt', 'finalPriceMinor', 'publicReason'],
} as const

export const lotState = {
  type: 'object',
  properties: {
    lotId: id,
    lotVersion: version,
    status: {
      type: 'string',
      enum: Object.values(lotStatuses),
    },
    currentPriceMinor: amount,
    nextBidMinor: amount,
    endsAt: nullableDateTime,
    hardEndsAt: nullableDateTime,
    outcome: { anyOf: [publicOutcome, { type: 'null' }] },
  },
  required: [
    'lotId',
    'lotVersion',
    'status',
    'currentPriceMinor',
    'nextBidMinor',
    'endsAt',
    'hardEndsAt',
    'outcome',
  ],
} as const
