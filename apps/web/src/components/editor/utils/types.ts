import type { components } from '@auction/api-client'

type Schemas = components['schemas']

export type Listing = Schemas['Listing']
export type SaleProfile = Schemas['SaleProfile']
export type ShippingCity = Schemas['ShippingCity']
export type Category = Schemas['Category']
export type ReviewInput = Schemas['ReviewInput']
export type ListingReviewInput = Schemas['ListingReviewInput']
export type AuctionDraft = Schemas['AuctionDraft']
export type AuctionDraftInput = Schemas['AuctionDraftInput']
export type AuctionSnapshot = Schemas['AuctionSnapshot']
export type AuctionTransitionInput = Schemas['AuctionTransitionInput']
export type BidderReviewInput = Schemas['BidderReviewInput']
export type EditorOrder = Schemas['EditorOrder']
export type MoneyOperation = Schemas['MoneyOperation']
export type ReconciliationInput = Schemas['ReconciliationInput']
export type Reconciliation = Schemas['Reconciliation']
export type EditorTicket = Schemas['EditorTicket']
export type SupportReply = Schemas['SupportReply']
export type Claim = Schemas['Claim']
export type ClaimDecisionInput = Schemas['ClaimDecisionInput']
export type AuditEvent =
  Schemas['EditorAuctionAuditEvent'] | Schemas['EditorOrderAuditEvent']

export type WriteState = {
  isPending?: boolean
  error?: string
  onReloadConflict?: () => void
}

export type ListingPreview = {
  listing: Listing
  photoUrls: string[]
  sellerName: string
  hasSellerAccess: boolean
}
