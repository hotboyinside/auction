import type { components } from '@auction/api-client'

type Schemas = components['schemas']

export type SaleProfile = Schemas['SaleProfile']
export type SaleProfileInput = Schemas['SaleProfileInput']
export type Listing = Schemas['Listing']
export type ListingInput = Schemas['ListingInput']
export type ShippingCity = Schemas['ShippingCity']
export type Category = Schemas['Category']
export type SellerOrder = Schemas['SellerOrder']
export type ShipmentInput = Schemas['ShipmentInput']
export type UploadStatus = Schemas['UploadStatus']

export type WriteState = {
  isPending?: boolean
  error?: string
  onReloadConflict?: () => void
}
