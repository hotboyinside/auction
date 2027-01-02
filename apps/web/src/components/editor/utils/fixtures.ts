import { active, auction, lot, lots } from '../../catalog/utils/fixtures'
import { approved, profile } from '../../seller/utils/fixtures'
import { checking, delivered, claim } from '../../orders/utils/fixtures'
import type {
  AuctionDraft,
  AuctionSnapshot,
  ListingPreview,
  MoneyOperation,
  EditorOrder,
  Reconciliation,
} from './types'

export { auction, claim }
export { categories, cities } from '../../seller/utils/fixtures'
export { ticket } from '../../orders/utils/fixtures'
export const pendingSeller = { ...profile, status: 'pending_review' } as const
export const item: ListingPreview = {
  listing: { ...approved, status: 'submitted' },
  sellerName: profile.displayName,
  hasSellerAccess: true,
  photoUrls: lot.photoUrls,
}
export const inventory: ListingPreview[] = lots.map((product, index) => ({
  ...item,
  listing: {
    ...approved,
    id: '07f406c7-08dc-42f3-9041-d9e3e219d48' + index,
    details: {
      ...approved.details,
      title: product.title,
      startPriceMinor: product.startPriceMinor,
    },
  },
  photoUrls: product.thumbnailUrl ? [product.thumbnailUrl] : [],
}))
export const draft: AuctionDraft = {
  id: auction.id,
  status: 'draft',
  version: 4,
  publicAuctionId: null,
  details: {
    title: auction.title,
    description: auction.description,
    timeZone: auction.timeZone,
    startsAt: auction.startsAt,
    rules: auction.rules,
    listings: inventory
      .slice(0, 3)
      .map(({ listing: { id, version } }) => ({ id, version })),
  },
}
export const nowMs = Date.parse('2026-12-26T14:00:00Z')
export const live: AuctionSnapshot = {
  auctionId: auction.id,
  auctionVersion: 14,
  serverNow: '2026-12-27T16:03:00Z',
  status: 'live',
  activeLot: active,
  lastSettledLot: null,
  publicReason: null,
}
export const paused: AuctionSnapshot = {
  ...live,
  auctionVersion: 15,
  status: 'paused',
  activeLot: null,
  publicReason: 'The auction is paused',
  resumeAt: null,
}
export const buyerId = 'ac2a7311-edd6-45f2-8d35-ed82164f88e5'
export const order: EditorOrder = {
  view: 'editor',
  order: checking.order,
  buyerId,
  sellerId: approved.sellerId,
  lastPaymentAttemptId: checking.lastPaymentAttemptId,
  activeMoneyOperationId: 'cb7fb51d-0abf-4380-a996-38fb2b297d6c',
  actions: ['request_reconciliation', 'contact_support'],
}
export const disputed: EditorOrder = {
  ...order,
  order: { ...delivered.order, openClaimId: claim.id, payoutStatus: 'blocked' },
  activeMoneyOperationId: null,
  actions: ['contact_support'],
}
export const operation: MoneyOperation = {
  id: 'cb7fb51d-0abf-4380-a996-38fb2b297d6c',
  orderId: order.order.id,
  kind: 'payment',
  status: 'reconciling',
  amountMinor: order.order.totalMinor,
  version: 2,
  updatedAt: '2026-12-30T16:04:00Z',
  providerOperationId: null,
}
export const reconciliation: Reconciliation = {
  id: 'fa01bd72-eac3-4f66-8168-acb2109e27f8',
  orderId: operation.orderId,
  operationId: operation.id,
  operation: operation.kind,
  status: 'checking',
}
