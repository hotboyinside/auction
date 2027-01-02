import { Money } from '../../ui/Money'
import type { Listing, ShippingCity } from '../utils/types'
import styles from '../utils/editor.module.scss'

export type ListingTermsProps = {
  details: Listing['details']
  cities: readonly ShippingCity[]
}
export function ListingTerms({ details, cities }: ListingTermsProps) {
  const cityName = (id: string) =>
    cities.find((city) => city.id === id)?.name ?? 'Город недоступен'

  return (
    <dl className={styles.facts}>
      <div>
        <dt>Стартовая цена</dt>
        <dd>
          <Money amountMinor={details.startPriceMinor} />
        </dd>
      </div>
      <div>
        <dt>Шаг ставки</dt>
        <dd>
          <Money amountMinor={details.bidStepMinor} />
        </dd>
      </div>
      <div>
        <dt>Отправка</dt>
        <dd>{cityName(details.shippingCityId)}</dd>
      </div>
      {details.destinations.map((route) => (
        <div key={route.destinationCityId}>
          <dt>
            {cityName(route.destinationCityId)} · {route.estimatedDays} дн.
          </dt>
          <dd>
            <Money amountMinor={route.priceMinor} zeroLabel="Бесплатно" />
          </dd>
        </div>
      ))}
    </dl>
  )
}
