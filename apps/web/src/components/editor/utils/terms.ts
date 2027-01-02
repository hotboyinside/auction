import { areBidAmountsValid } from '@auction/api-client/validation'
import type { ListingPreview, ShippingCity } from './types'

export function approvalBlock(
  item: ListingPreview,
  cities: readonly ShippingCity[],
) {
  const { details } = item.listing
  const hasCity = (id: string) => cities.some((city) => city.id === id)

  if (!item.hasSellerAccess) {
    return 'У продавца нет действующего допуска'
  }

  if (
    !hasCity(details.shippingCityId) ||
    !details.destinations.length ||
    details.destinations.some((route) => !hasCity(route.destinationCityId))
  ) {
    return 'Направление больше недоступно. Верните вещь на уточнение доставки'
  }

  if (
    details.destinations.some(
      (route) =>
        !areBidAmountsValid({
          amountMinor: details.startPriceMinor,
          bidStepMinor: details.bidStepMinor,
          deliveryPriceMinor: route.priceMinor,
        }),
    )
  ) {
    return 'Цена с шагом ставки или доставкой превышает допустимую сумму'
  }
}
