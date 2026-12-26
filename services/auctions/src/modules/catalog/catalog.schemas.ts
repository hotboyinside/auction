import type { components } from '@auction/api-client'
import {
  activeAuctionStatuses,
  publicAuctionStatuses,
} from '@auction/api-client/auction-statuses'
import { page, pageQuery, nullableId } from '../../utils/resource-schemas.js'
import {
  id,
  dateTime,
  nullableText,
  publicReasonCode,
  lotState,
} from '../../utils/auction-schemas.js'
import { draftInput } from '../auctions/auctions.schemas.js'
import { listingInput } from '../listings/listings.schemas.js'

export type Category = components['schemas']['Category']
export type Auction = components['schemas']['Auction']
export type AuctionSummary = components['schemas']['AuctionSummary']
export type Lot = components['schemas']['Lot']
export type LotSummary = components['schemas']['LotSummary']
export type PageQuery = { limit?: string; cursor?: string }
export type CatalogQuery = PageQuery & {
  status?: (typeof activeAuctionStatuses)[number]
}

export const auctionQuery = {
  ...pageQuery,
  properties: {
    ...pageQuery.properties,
    status: { type: 'string', enum: activeAuctionStatuses },
  },
} as const

export const auctionParams = {
  type: 'object',
  required: ['auctionId'],
  properties: { auctionId: id },
} as const

export const lotParams = {
  type: 'object',
  required: ['lotId'],
  properties: { lotId: id },
} as const

const category = {
  type: 'object',
  required: ['id', 'name', 'parentId'],
  properties: { id, name: { type: 'string' }, parentId: nullableId },
} as const

export const categoryPage = page(category)

const text = { type: 'string' } as const
const auctionSummary = {
  type: 'object',
  required: ['id', 'title', 'startsAt', 'timeZone', 'status', 'publicUrl'],
  properties: {
    id,
    title: text,
    startsAt: dateTime,
    timeZone: text,
    status: {
      type: 'string',
      enum: publicAuctionStatuses,
    },
    publicUrl: text,
  },
} as const

export const auction = {
  type: 'object',
  required: [...auctionSummary.required, 'description', 'rules'],
  properties: {
    ...auctionSummary.properties,
    description: text,
    rules: draftInput.properties.rules,
    publicReasonCode,
    publicReason: nullableText,
    resumeAt: { anyOf: [dateTime, { type: 'null' }] },
  },
} as const

const lotFields = {
  id,
  auctionId: id,
  position: { type: 'integer' },
  title: text,
  publicUrl: text,
  startPriceMinor: listingInput.properties.startPriceMinor,
} as const

const lotRequired = [
  'id',
  'auctionId',
  'position',
  'title',
  'publicUrl',
  'startPriceMinor',
] as const

const lotSummary = {
  type: 'object',
  required: [...lotRequired, 'thumbnailUrl', 'status'],
  properties: {
    ...lotFields,
    thumbnailUrl: { type: ['string', 'null'] },
    status: lotState.properties.status,
  },
} as const

export const lot = {
  type: 'object',
  required: [
    ...lotRequired,
    'description',
    'condition',
    'provenance',
    'contents',
    'photoUrls',
    'category',
    'seller',
    'bidStepMinor',
    'live',
  ],
  properties: {
    ...lotFields,
    description: text,
    condition: text,
    provenance: text,
    contents: text,
    photoUrls: { type: 'array', items: text },
    category,
    seller: {
      type: 'object',
      required: ['displayName'],
      properties: { displayName: text },
    },
    bidStepMinor: listingInput.properties.bidStepMinor,
    live: lotState,
  },
} as const

export const auctionPage = page(auctionSummary)
export const lotPage = page(lotSummary)
