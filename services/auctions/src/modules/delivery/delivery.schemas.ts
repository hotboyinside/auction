import { deliveryLimits } from '@auction/api-client/limits'
import type { components } from '@auction/api-client'
import { id, dateTime } from '../../utils/auction-schemas.js'
import { page, pageQuery } from '../../utils/resource-schemas.js'
import type { PageQuery } from '../catalog/catalog.schemas.js'
import { listingInput } from '../listings/listings.schemas.js'

export type ShippingCity = components['schemas']['ShippingCity']
export type DeliveryOption = components['schemas']['DeliveryOption']
export type DeliveryQuote = components['schemas']['DeliveryQuote']
export type DeliveryQuoteInput = components['schemas']['DeliveryQuoteInput']

export type CityQuery = PageQuery & { q?: string }
export type OptionQuery = PageQuery & { cityId: string }

export const cityQuery = {
  ...pageQuery,
  properties: {
    ...pageQuery.properties,
    q: {
      type: 'string',
      minLength: 1,
      maxLength: deliveryLimits.maxCityQueryLength,
      pattern: '^[^\\u0000]+$',
    },
  },
} as const

export const optionQuery = {
  ...pageQuery,
  required: ['cityId'],
  properties: { ...pageQuery.properties, cityId: id },
} as const

export const quoteInput = {
  type: 'object',
  additionalProperties: false,
  required: ['pickupPointId'],
  properties: { pickupPointId: id },
} as const

const name = {
  type: 'string',
  minLength: 1,
  maxLength: deliveryLimits.maxCityNameLength,
} as const

const pickupPoint = {
  type: 'object',
  required: ['id', 'cityId', 'city', 'address'],
  properties: {
    id,
    cityId: id,
    city: name,
    address: {
      type: 'string',
      minLength: 1,
      maxLength: deliveryLimits.maxAddressLength,
    },
  },
} as const

const { priceMinor, estimatedDays } =
  listingInput.properties.destinations.items.properties

export const cityPage = page({
  type: 'object',
  required: ['id', 'name'],
  properties: { id, name },
} as const)

export const optionPage = page({
  type: 'object',
  required: ['point', 'priceMinor', 'estimatedDays'],
  properties: { point: pickupPoint, priceMinor, estimatedDays },
} as const)

export const deliveryQuote = {
  type: 'object',
  required: [
    'id',
    'lotId',
    'pickupPoint',
    'priceMinor',
    'estimatedDays',
    'status',
    'expiresAt',
  ],
  properties: {
    id,
    lotId: id,
    pickupPoint,
    priceMinor,
    estimatedDays,
    status: { type: 'string', enum: ['quoted', 'locked'] },
    expiresAt: { anyOf: [dateTime, { type: 'null' }] },
  },
} as const
