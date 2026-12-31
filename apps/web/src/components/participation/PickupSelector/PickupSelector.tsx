'use client'

import { useState } from 'react'
import { CheckCircleIcon } from '../../icons/CheckCircleIcon'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { ErrorState } from '../../ui/ErrorState'
import { Input } from '../../ui/Input'
import { Loader } from '../../ui/Loader'
import { Money } from '../../ui/Money'
import { deliveryTime } from '../utils/delivery'
import type {
  DeliveryOption,
  DeliveryQuoteInput,
  PickupDetails,
  ShippingCity,
} from '../utils/types'
import styles from './PickupSelector.module.scss'

export type PickupSelectorProps = {
  city: ShippingCity
  options: readonly DeliveryOption[]
  details: PickupDetails
  initialPointId?: string
  state?: 'ready' | 'loading' | 'error'
  hasMapError?: boolean
  isQuoting?: boolean
  quoteError?: string
  onConfirm: (input: DeliveryQuoteInput) => void
  onRetry: () => void
  onChangeCity: () => void
  onClose: () => void
}

export function PickupSelector(props: PickupSelectorProps) {
  const { city, state, isQuoting, onClose, onChangeCity, onRetry } = props
  const options = props.options.filter(({ point }) => point.cityId === city.id)
  let content

  if (state === 'loading') {
    content = <Loader label="Загружаем пункты выдачи" />
  } else if (state === 'error') {
    content = (
      <ErrorState
        title="Не удалось загрузить пункты выдачи"
        message="Проверьте подключение к интернету."
        onRetry={onRetry}
      />
    )
  } else if (!options.length) {
    content = (
      <Alert tone="warning" title="Нет доступных пунктов">
        Для этого лота доставка в выбранный город недоступна. Выберите другой
        город.
      </Alert>
    )
  } else {
    content = <Points key={city.id} {...props} options={options} />
  }

  return (
    <div className={styles.selector}>
      <Dialog isOpen title={'Пункт выдачи · ' + city.name} onClose={onClose}>
        <div className={styles.controls}>
          <button
            type="button"
            disabled={isQuoting}
            onClick={() => onChangeCity()}
          >
            Изменить город
          </button>
          <button type="button" onClick={() => onClose()}>
            Закрыть
          </button>
        </div>
        {content}
      </Dialog>
    </div>
  )
}

function Points({
  options,
  details,
  initialPointId,
  hasMapError,
  isQuoting = false,
  quoteError,
  onConfirm,
}: PickupSelectorProps) {
  const [selectedId, setSelectedId] = useState(initialPointId)
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'map' | 'list'>('map')
  const isMapAvailable =
    !hasMapError && options.every(({ point }) => details[point.id])

  const search = query.trim().toLocaleLowerCase('ru')
  const matches = options.map(({ point }) =>
    point.address.toLocaleLowerCase('ru').includes(search),
  )

  const selected = options.find(
    ({ point }, index) => matches[index] && point.id === selectedId,
  )

  const hours = selected && details[selected.point.id]?.hours

  function selectPoint(id: string) {
    setSelectedId(id)
    setQuery('')
  }

  return (
    <>
      {isMapAvailable ? (
        <div
          className={styles.views}
          role="group"
          aria-label="Вид пунктов выдачи"
        >
          <Button
            variant={view === 'map' ? 'primary' : 'secondary'}
            aria-pressed={view === 'map'}
            onClick={() => {
              setQuery('')
              setView('map')
            }}
          >
            На карте
          </Button>
          <Button
            variant={view === 'list' ? 'primary' : 'secondary'}
            aria-pressed={view === 'list'}
            onClick={() => setView('list')}
          >
            Списком
          </Button>
        </div>
      ) : (
        <Alert tone="warning" title="Карта недоступна">
          Выберите пункт в списке.
        </Alert>
      )}
      <div
        className={styles.points}
        data-view={isMapAvailable ? view : 'list'}
        data-has-map={isMapAvailable}
      >
        <div className={styles.list}>
          <Input
            type="search"
            label="Поиск по адресу"
            placeholder="Улица или номер дома"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {!matches.some(Boolean) && (
            <span role="status">Пункты не найдены. Проверьте адрес.</span>
          )}
          <div
            className={styles.rows}
            role="group"
            aria-label="Список пунктов выдачи"
          >
            {options.map(({ point, priceMinor, estimatedDays }, index) => {
              if (!matches[index]) {
                return null
              }

              const isSelected = selectedId === point.id

              return (
                <button
                  key={point.id}
                  type="button"
                  disabled={isQuoting}
                  aria-pressed={isSelected}
                  onClick={() => selectPoint(point.id)}
                >
                  <span className={styles.number}>{index + 1}</span>
                  <span>
                    <strong>{point.address}</strong>
                    <span className={styles.rate}>
                      <Money amountMinor={priceMinor} /> · обычно за{' '}
                      {deliveryTime(estimatedDays)}
                    </span>
                  </span>
                  {isSelected && <CheckCircleIcon size={20} />}
                </button>
              )
            })}
          </div>
        </div>
        {isMapAvailable && (
          <div
            role="group"
            aria-label="Карта пунктов выдачи"
            className={styles.map}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 400 320"
              preserveAspectRatio="none"
            >
              <path
                className={styles.park}
                d="M5 11H131L133 63L41 95L5 65Z M278 251L388 236V310H291Z"
              />
              <path
                className={styles.streets}
                d="M-5 72L127 39L413 77M-5 158L117 123L405 161M21 -5L96 335M85 -5L138 179L117 331M158 -5L130 331M249 -5L209 327M344 -5L300 326M402 226L203 212L-7 282M292 -3L255 320M161 90L403 112M56 215L403 261"
              />
              <path
                className={styles.river}
                d="M-9 186C38 224 101 155 174 181S316 206 410 167"
              />
              <path
                className={styles.avenues}
                d="M-7 123L144 80L408 116M190 -5L175 105L152 211L234 333M-5 252L205 203L411 233M345 -5L300 326"
              />
            </svg>
            <span className={styles.caption}>Схема для примера</span>
            {options.map(({ point }, index) => {
              const position = details[point.id]

              if (!position || !matches[index]) {
                return null
              }

              return (
                <button
                  type="button"
                  key={point.id}
                  disabled={isQuoting}
                  aria-label={'Пункт ' + (index + 1) + ', ' + point.address}
                  aria-pressed={selectedId === point.id}
                  style={{ left: position.x + '%', top: position.y + '%' }}
                  onClick={() => selectPoint(point.id)}
                >
                  {index + 1}
                </button>
              )
            })}
          </div>
        )}
      </div>
      <div className={styles.detail}>
        <div role="status" aria-atomic="true">
          {selected ? (
            <>
              <strong>{selected.point.address}</strong>
              {hours && <span>{hours}</span>}
              <span>
                Доставка · <Money amountMinor={selected.priceMinor} /> · обычно
                за {deliveryTime(selected.estimatedDays)}
              </span>
            </>
          ) : (
            'Выберите удобный пункт выдачи'
          )}
        </div>
        {quoteError && <Alert tone="danger">{quoteError}</Alert>}
        {selected && (
          <Button
            isLoading={isQuoting}
            loadingLabel="Уточняем цену"
            onClick={() => onConfirm({ pickupPointId: selected.point.id })}
          >
            Выбрать этот пункт
          </Button>
        )}
      </div>
    </>
  )
}
