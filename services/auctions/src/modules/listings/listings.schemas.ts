import type { components } from '@auction/api-client'

export type ListingCreateInput = components['schemas']['ListingCreateInput']
export type ListingInput = components['schemas']['ListingInput']
export type Listing = components['schemas']['Listing']
export type ListingStatus = Listing['status']
export type ListingReviewInput = components['schemas']['ListingReviewInput']
export type ReviewDecision = components['schemas']['ReviewDecision']
export type Submission = components['schemas']['Submission']
export type Category = components['schemas']['Category']

const uuid = { type: 'string', format: 'uuid' } as const
const timestamp = { type: 'string', format: 'date-time' } as const
const nullableId = { anyOf: [uuid, { type: 'null' }] } as const
const reason = { type: 'string', minLength: 1, maxLength: 1000 } as const
const positivePrice = {
  type: 'integer',
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
} as const

const statuses = [
  'draft',
  'submitted',
  'changes_requested',
  'approved',
  'rejected',
  'assigned',
] as const satisfies readonly ListingStatus[]

const decisions = ['approve', 'request_changes', 'reject'] as const
const decision = { type: 'string', enum: decisions } as const

export const listingParams = {
  type: 'object',
  required: ['listingId'],
  properties: { listingId: uuid },
} as const

export const listingPhotoParams = {
  type: 'object',
  required: ['listingId', 'photoId'],
  properties: { listingId: uuid, photoId: uuid },
} as const

export const listingHeaders = {
  type: 'object',
  required: ['idempotency-key'],
  properties: {
    'idempotency-key': uuid,
    'if-match': { type: 'string', minLength: 1, maxLength: 128 },
  },
} as const

export const pageQuery = {
  type: 'object',
  additionalProperties: false,
  properties: {
    cursor: { type: 'string', minLength: 1, maxLength: 512 },
    limit: { type: 'string', pattern: '^(?:[1-9]|[1-9][0-9]|100)$' },
  },
} as const

export const editorListingQuery = {
  ...pageQuery,
  properties: {
    ...pageQuery.properties,
    status: { type: 'string', enum: statuses },
    categoryId: uuid,
  },
} as const

export const listingCreateInput = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'description',
    'condition',
    'provenance',
    'contents',
    'photoIds',
    'categoryId',
    'startPriceMinor',
    'bidStepMinor',
    'destinations',
  ],
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 140 },
    description: { type: 'string', minLength: 1, maxLength: 4000 },
    condition: { type: 'string', minLength: 1, maxLength: 1500 },
    provenance: reason,
    contents: { type: 'string', minLength: 1, maxLength: 1500 },
    photoIds: { type: 'array', minItems: 1, maxItems: 12, items: uuid },
    categoryId: uuid,
    startPriceMinor: positivePrice,
    bidStepMinor: positivePrice,
    shippingCityId: uuid,
    destinations: {
      type: 'array',
      minItems: 1,
      maxItems: 100,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['destinationCityId', 'priceMinor', 'estimatedDays'],
        properties: {
          destinationCityId: uuid,
          priceMinor: { ...positivePrice, minimum: 0 },
          estimatedDays: { type: 'integer', minimum: 1, maximum: 120 },
        },
      },
    },
  },
} as const

export const listingInput = {
  ...listingCreateInput,
  required: [...listingCreateInput.required, 'shippingCityId'],
} as const

export const listingResponse = {
  type: 'object',
  required: [
    'id',
    'sellerId',
    'status',
    'version',
    'details',
    'reviewComment',
    'assignedAuctionId',
    'publicLotId',
  ],
  properties: {
    id: uuid,
    sellerId: uuid,
    status: { type: 'string', enum: statuses },
    version: positivePrice,
    details: listingInput,
    reviewComment: { anyOf: [reason, { type: 'null' }] },
    assignedAuctionId: nullableId,
    publicLotId: nullableId,
  },
} as const

export const listingReviewInput = {
  type: 'object',
  additionalProperties: false,
  required: ['decision'],
  properties: { decision, reason, categoryId: uuid },
} as const

export const listingDecision = {
  type: 'object',
  required: ['id', 'targetId', 'decision', 'recordedAt'],
  properties: { id: uuid, targetId: uuid, decision, recordedAt: timestamp },
} as const

export const listingSubmission = {
  type: 'object',
  required: ['id', 'listingId', 'status', 'submittedAt'],
  properties: {
    id: uuid,
    listingId: uuid,
    status: { const: 'submitted' },
    submittedAt: timestamp,
  },
} as const

const category = {
  type: 'object',
  required: ['id', 'name', 'parentId'],
  properties: { id: uuid, name: { type: 'string' }, parentId: nullableId },
} as const

function page<T>(items: T) {
  return {
    type: 'object',
    required: ['data', 'pagination'],
    properties: {
      data: { type: 'array', items },
      pagination: {
        type: 'object',
        required: ['nextCursor'],
        properties: { nextCursor: { type: ['string', 'null'] } },
      },
    },
  } as const
}

export const listingPage = page(listingResponse)
export const categoryPage = page(category)
