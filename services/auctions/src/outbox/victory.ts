import {
  rabbitEventTypes,
  rabbitExchanges,
  type LotWonEvent,
} from '@auction/event-contracts'
import type { QuoteRow } from '../modules/delivery/delivery.repository.js'

type Victory = {
  outcomeId: string
  finalizedAt: Date
  auctionId: string
  lotId: string
  title: string
  contents: string
  buyerId: string
  sellerId: string
  sellerAccountId: string
  lotPriceMinor: number
  quote: Pick<QuoteRow, 'id' | 'pickupPoint' | 'priceMinor'>
}

export function victoryMessage({ quote, finalizedAt, ...sale }: Victory) {
  const totalMinor = sale.lotPriceMinor + quote.priceMinor

  if (!Number.isSafeInteger(totalMinor)) {
    throw new Error('Invalid order total')
  }

  const occurredAt = finalizedAt.toISOString()

  return {
    exchange: rabbitExchanges.orders,
    envelope: {
      id: sale.outcomeId,
      version: 1,
      type: rabbitEventTypes.lotWon,
      occurredAt,
      payload: {
        ...sale,
        finalizedAt: occurredAt,
        currency: 'RUB',
        deliveryQuoteId: quote.id,
        deliveryPoint: quote.pickupPoint,
        deliveryMinor: quote.priceMinor,
        totalMinor,
      },
    } satisfies LotWonEvent,
  }
}
