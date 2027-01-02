'use client'

import { deliveryLimits } from '@auction/api-client/limits'
import { Input } from '../../ui/Input'
import { Loader } from '../../ui/Loader'
import { ErrorState } from '../../ui/ErrorState'
import type { ShippingCity } from '../utils/types'
import styles from './CitySearch.module.scss'

export type CitySearchProps = {
  query: string
  cities: readonly ShippingCity[]
  state?: 'ready' | 'loading' | 'error'
  onQueryChange: (query: string) => void
  onSelect: (city: ShippingCity) => void
  onRetry: () => void
}

export function CitySearch({
  query,
  cities,
  state = 'ready',
  onQueryChange,
  onSelect,
  onRetry,
}: CitySearchProps) {
  return (
    <div className={styles.search}>
      <Input
        type="search"
        autoComplete="off"
        maxLength={deliveryLimits.maxCityQueryLength}
        label="Город получения"
        placeholder="Начните вводить название"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
      />
      {state === 'loading' && <Loader label="Ищем города" />}
      {state === 'error' && (
        <ErrorState
          title="Не удалось загрузить города"
          message="Проверьте подключение к интернету."
          onRetry={onRetry}
        />
      )}
      {state === 'ready' && !cities.length && (
        <span role="status">
          Город не найден. Проверьте название или выберите другой город.
        </span>
      )}
      {state === 'ready' && cities.length > 0 && (
        <ul aria-label="Города">
          {cities.map((city) => (
            <li key={city.id}>
              <button type="button" onClick={() => onSelect(city)}>
                {city.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
