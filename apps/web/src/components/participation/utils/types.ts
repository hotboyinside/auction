import type { components } from '@auction/api-client'

type Schemas = components['schemas']

export type EmailChallengeCreate = Schemas['EmailChallengeCreate']
export type EmailChallenge = Schemas['EmailChallenge']
export type EmailCode = Schemas['EmailCode']
export type ShippingCity = Schemas['ShippingCity']
export type DeliveryOption = Schemas['DeliveryOption']
export type DeliveryQuoteInput = Schemas['DeliveryQuoteInput']
export type DeliveryQuote = Schemas['DeliveryQuote']
export type QuotedDelivery = DeliveryQuote & { status: 'quoted' }

// Координаты в процентах относятся только к демонстрационной схеме города.
export type PickupDetails = Record<
  string,
  | {
      x: number
      y: number
      hours?: string
    }
  | undefined
>
