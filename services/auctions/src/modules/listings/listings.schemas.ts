import { listingLimits } from '@auction/api-client/limits'
import type { components } from '@auction/api-client'
import {
  uuid,
  timestamp,
  nullableId,
  pageQuery,
  page,
} from '../../utils/resource-schemas.js'

export type ListingCreateInput = components['schemas']['ListingCreateInput']
export type ListingInput = components['schemas']['ListingInput']
export type Listing = components['schemas']['Listing']
export type ListingStatus = Listing['status']
export type ListingReviewInput = components['schemas']['ListingReviewInput']
export type ReviewDecision = components['schemas']['ReviewDecision']
export type Submission = components['schemas']['Submission']

const reason = {
  type: 'string',
  minLength: 1,
  maxLength: listingLimits.maxReviewReasonLength,
} as const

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
    title: {
      type: 'string',
      minLength: 1,
      maxLength: listingLimits.maxTitleLength,
    },
    description: {
      type: 'string',
      minLength: 1,
      maxLength: listingLimits.maxDescriptionLength,
    },
    condition: {
      type: 'string',
      minLength: 1,
      maxLength: listingLimits.maxConditionLength,
    },
    provenance: {
      type: 'string',
      minLength: 1,
      maxLength: listingLimits.maxProvenanceLength,
    },
    contents: {
      type: 'string',
      minLength: 1,
      maxLength: listingLimits.maxContentsLength,
    },
    photoIds: {
      type: 'array',
      minItems: listingLimits.minPhotos,
      maxItems: listingLimits.maxPhotos,
      items: uuid,
    },
    categoryId: uuid,
    startPriceMinor: positivePrice,
    bidStepMinor: positivePrice,
    shippingCityId: uuid,
    destinations: {
      type: 'array',
      minItems: listingLimits.minRoutes,
      maxItems: listingLimits.maxRoutes,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['destinationCityId', 'priceMinor', 'estimatedDays'],
        properties: {
          destinationCityId: uuid,
          priceMinor: { ...positivePrice, minimum: 0 },
          estimatedDays: {
            type: 'integer',
            minimum: listingLimits.minEstimatedDays,
            maximum: listingLimits.maxEstimatedDays,
          },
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

export const listingPage = page(listingResponse)
