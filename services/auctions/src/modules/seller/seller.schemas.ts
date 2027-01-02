import { ifMatchField, paginationFields } from '@auction/api-client/validation'
import { sellerLimits } from '@auction/api-client/limits'

export const sellerStatuses = [
  'pending_review',
  'changes_requested',
  'approved',
  'rejected',
] as const
const reviewActions = ['approve', 'request_changes', 'reject'] as const

const uuid = { type: 'string', format: 'uuid' } as const
const reviewReason = {
  type: 'string',
  minLength: 1,
  maxLength: sellerLimits.maxReviewReasonLength,
} as const

const status = { type: 'string', enum: sellerStatuses } as const
const decision = { type: 'string', enum: reviewActions } as const

export const sellerParams = {
  type: 'object',
  required: ['sellerId'],
  properties: { sellerId: uuid },
} as const

export const sellerWriteHeaders = {
  type: 'object',
  required: ['idempotency-key'],
  properties: {
    'idempotency-key': uuid,
    'if-match': ifMatchField,
  },
} as const

export const sellerInput = {
  type: 'object',
  additionalProperties: false,
  required: ['displayName', 'phone', 'shippingCityId', 'acceptsDispatchTerms'],
  properties: {
    displayName: {
      type: 'string',
      minLength: 1,
      maxLength: sellerLimits.maxDisplayNameLength,
    },
    phone: {
      type: 'string',
      minLength: 1,
      maxLength: sellerLimits.maxPhoneLength,
    },
    shippingCityId: uuid,
    acceptsDispatchTerms: { const: true },
  },
} as const

export const sellerResponse = {
  type: 'object',
  required: [
    ...sellerInput.required,
    'id',
    'status',
    'version',
    'reviewComment',
  ],
  properties: {
    ...sellerInput.properties,
    acceptsDispatchTerms: { type: 'boolean' },
    id: uuid,
    status,
    version: { type: 'integer', minimum: 1 },
    reviewComment: { anyOf: [reviewReason, { type: 'null' }] },
  },
} as const

export const sellerListQuery = {
  type: 'object',
  additionalProperties: false,
  properties: {
    status,
    ...paginationFields,
  },
} as const

export const sellerPage = {
  type: 'object',
  required: ['data', 'pagination'],
  properties: {
    data: { type: 'array', items: sellerResponse },
    pagination: {
      type: 'object',
      required: ['nextCursor'],
      properties: { nextCursor: { type: ['string', 'null'] } },
    },
  },
} as const

export const reviewInput = {
  type: 'object',
  additionalProperties: false,
  required: ['decision'],
  properties: { decision, reason: reviewReason },
} as const

export const reviewResponse = {
  type: 'object',
  required: ['id', 'targetId', 'decision', 'recordedAt'],
  properties: {
    id: uuid,
    targetId: uuid,
    decision,
    recordedAt: { type: 'string', format: 'date-time' },
  },
} as const
