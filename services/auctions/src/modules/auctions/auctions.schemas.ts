import { auctionLimits } from '@auction/api-client/limits'
import type { components } from '@auction/api-client'
import { auctionPublicationStatuses } from '@auction/api-client/auction-statuses'
import { lotStatuses } from '@auction/api-client/lot-statuses'
import { publicReasonCode } from '../../utils/auction-schemas.js'
import {
  uuid,
  timestamp,
  nullableId,
  pageQuery,
  page,
} from '../../utils/resource-schemas.js'

export type AuctionDraftInput = components['schemas']['AuctionDraftInput']
export type AuctionDraft = components['schemas']['AuctionDraft']
export type Publication = components['schemas']['Publication']
export type WithdrawalInput = components['schemas']['LotWithdrawalInput']
export type Withdrawal = components['schemas']['LotWithdrawal']
export type AuctionQuery = {
  limit?: string
  cursor?: string
  status?: AuctionDraft['status']
}

const version = {
  type: 'integer',
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
} as const

const seconds = {
  type: 'integer',
  minimum: 1,
  maximum: auctionLimits.maxDurationSeconds,
} as const

const status = {
  type: 'string',
  enum: Object.values(auctionPublicationStatuses),
} as const

export const auctionQuery = {
  ...pageQuery,
  properties: { ...pageQuery.properties, status },
} as const

export const auctionParams = {
  type: 'object',
  required: ['auctionId'],
  properties: { auctionId: uuid },
} as const
export const lotParams = {
  type: 'object',
  required: ['lotId'],
  properties: { lotId: uuid },
} as const

export const draftInput = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'description',
    'startsAt',
    'timeZone',
    'rules',
    'listings',
  ],
  properties: {
    title: {
      type: 'string',
      minLength: 1,
      maxLength: auctionLimits.maxTitleLength,
    },
    description: {
      type: 'string',
      minLength: 1,
      maxLength: auctionLimits.maxDescriptionLength,
    },
    startsAt: timestamp,
    timeZone: {
      type: 'string',
      minLength: 1,
      maxLength: auctionLimits.maxTimeZoneLength,
    },
    rules: {
      type: 'object',
      additionalProperties: false,
      required: [
        'initialDurationSeconds',
        'extensionWindowSeconds',
        'maximumDurationSeconds',
      ],
      properties: {
        initialDurationSeconds: seconds,
        extensionWindowSeconds: seconds,
        maximumDurationSeconds: seconds,
      },
    },
    listings: {
      type: 'array',
      maxItems: auctionLimits.maxListings,
      uniqueItems: true,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'version'],
        properties: { id: uuid, version },
      },
    },
  },
} as const

export const draft = {
  type: 'object',
  required: ['id', 'version', 'status', 'details', 'publicAuctionId'],
  properties: {
    id: uuid,
    version,
    status,
    details: draftInput,
    publicAuctionId: nullableId,
  },
} as const

export const auctionPage = page(draft)

export const publicationInput = {
  type: 'object',
  additionalProperties: false,
  required: ['sellerTermsConfirmed'],
  properties: { sellerTermsConfirmed: { type: 'boolean', const: true } },
} as const

export const publication = {
  type: 'object',
  required: ['id', 'auctionId', 'publicUrl', 'publishedAt'],
  properties: {
    id: uuid,
    auctionId: uuid,
    publicUrl: { type: 'string' },
    publishedAt: timestamp,
  },
} as const

export const withdrawalInput = {
  type: 'object',
  additionalProperties: false,
  required: ['expectedLotVersion', 'reason'],
  properties: {
    expectedLotVersion: version,
    reason: {
      type: 'string',
      minLength: 1,
      maxLength: auctionLimits.maxWithdrawalReasonLength,
    },
  },
} as const

const empty = { type: 'null' } as const
export const withdrawal = {
  type: 'object',
  required: ['id', 'lotId', 'recordedAt', 'current'],
  properties: {
    id: uuid,
    lotId: uuid,
    recordedAt: timestamp,
    current: {
      type: 'object',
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
      properties: {
        lotId: uuid,
        lotVersion: version,
        status: { const: lotStatuses.cancelled },
        currentPriceMinor: empty,
        nextBidMinor: empty,
        endsAt: empty,
        hardEndsAt: empty,
        outcome: {
          type: 'object',
          required: [
            'status',
            'finalizedAt',
            'finalPriceMinor',
            'publicReasonCode',
            'publicReason',
          ],
          properties: {
            status: { const: lotStatuses.cancelled },
            finalizedAt: timestamp,
            finalPriceMinor: empty,
            publicReasonCode,
            publicReason: { type: 'string' },
          },
        },
      },
    },
  },
} as const
