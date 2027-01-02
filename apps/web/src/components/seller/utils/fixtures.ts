import { listingLimits } from '@auction/api-client/limits'
import { auction, lot } from '../../catalog/utils/fixtures'
import { awaiting, paid, delivered } from '../../orders/utils/fixtures'
import { cities } from '../../participation/utils/fixtures'
import type { ListingPhoto } from '../ListingPhotos'
import type { Listing, SaleProfile, SellerOrder, Category } from './types'

export { cities, auction }
export const profile: SaleProfile = {
  id: '64913aec-4a14-47fb-81d1-45f1ed2be5d0',
  status: 'approved',
  displayName: lot.seller.displayName,
  phone: '+7 000 111-22-33',
  shippingCityId: cities[2].id,
  acceptsDispatchTerms: true,
  version: 3,
  reviewComment: null,
}
export const categories: Category[] = [
  lot.category,
  {
    id: 'd34bceca-48b2-4549-a959-07cc332f5316',
    name: 'Картриджи',
    parentId: null,
  },
]

export const photoPool = Array.from(
  { length: listingLimits.maxPhotos },
  (_, index) => ({
    id: 'fbed96a7-71a7-43ef-978f-dc52dabbfcf' + index.toString(16),
    src: lot.photoUrls[index % lot.photoUrls.length] ?? null,
    status: 'ready' as const,
  }),
)

export const photos = photoPool.slice(0, lot.photoUrls.length)

export function withDemoPhoto(images: readonly ListingPhoto[]) {
  const next = photoPool.find(
    ({ id }) => !images.some((photo) => photo.id === id),
  )

  return next ? [...images, next] : images
}

export const draft: Listing = {
  id: '52f3523c-7361-44db-981d-43654d23f3a5',
  sellerId: profile.id,
  status: 'draft',
  version: 1,
  reviewComment: null,
  publicLotId: null,
  assignedAuctionId: null,
  details: {
    title: lot.title,
    description: lot.description,
    condition: lot.condition,
    contents: lot.contents,
    provenance: lot.provenance,
    categoryId: lot.category.id,
    photoIds: photos.map(({ id }) => id),
    startPriceMinor: lot.startPriceMinor,
    bidStepMinor: lot.bidStepMinor,
    shippingCityId: cities[1].id,
    destinations: [
      { destinationCityId: cities[0].id, priceMinor: 35000, estimatedDays: 3 },
      { destinationCityId: cities[2].id, priceMinor: 25000, estimatedDays: 2 },
    ],
  },
}
export const approved: Listing = { ...draft, status: 'approved', version: 3 }
export const published: Listing = {
  ...approved,
  status: 'assigned',
  version: 4,
  assignedAuctionId: auction.id,
  publicLotId: lot.id,
}
export const sale: SellerOrder = {
  view: 'seller',
  order: awaiting.order,
  dispatch: null,
  proceeds: null,
  claimNextStep: null,
  actions: ['contact_support'],
}
const commission = 21000
export const toShip: SellerOrder = {
  ...sale,
  order: paid.order,
  actions: ['report_shipment', 'contact_support'],
  dispatch: {
    point: paid.deliveryPoint,
    recipientName: 'Анна Ветрова',
    recipientPhone: '+7 000 123-45-67',
  },
  proceeds: {
    grossMinor: paid.order.totalMinor,
    platformCommissionMinor: commission,
    netMinor: paid.order.totalMinor - commission,
  },
}
export const reported: SellerOrder = {
  ...toShip,
  order: {
    ...paid.order,
    version: 5,
    shipment: {
      ...paid.order.shipment,
      status: 'reported',
      trackingNumber: 'PK-4056-8091',
      carrierName: 'Пример доставки',
    },
  },
}
export const received: SellerOrder = {
  ...sale,
  order: delivered.order,
  proceeds: toShip.proceeds,
}
