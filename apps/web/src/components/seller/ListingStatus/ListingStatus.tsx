import { LotPhoto } from '../../catalog/LotPhoto'
import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { DateTime } from '../../ui/DateTime'
import { Link } from '../../ui/Link'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import type { Category, Listing, ShippingCity } from '../utils/types'
import styles from './ListingStatus.module.scss'

export type ListingStatusProps = {
  listing: Listing
  cities: readonly ShippingCity[]
  categories: readonly Category[]
  photo: string | null
  lotHref: (publicLotId: string) => string
  schedule?: { id: string; title: string; startsAt: string; timeZone: string }
}

const states = {
  draft: ['Черновик', 'neutral'],
  submitted: ['На проверке', 'warning'],
  changes_requested: ['Нужно уточнение', 'warning'],
  rejected: ['Заявка отклонена', 'danger'],
  approved: ['Одобрено', 'success'],
  assigned: ['Лот назначен', 'success'],
} as const

export function ListingStatus({
  listing,
  cities,
  categories,
  photo,
  lotHref,
  schedule,
}: ListingStatusProps) {
  const { status, reviewComment, details, assignedAuctionId, publicLotId } =
    listing

  const [label, tone] = states[status]
  const category = categories.find(({ id }) => id === details.categoryId)
  const city = (cityId: string) =>
    cities.find(({ id }) => id === cityId)?.name ?? 'Город недоступен'

  return (
    <Panel className={styles.summary}>
      <div className={styles.item}>
        <LotPhoto className={styles.image} src={photo} alt={details.title} />
        <div>
          <div role="status">
            <Badge tone={tone}>{label}</Badge>
          </div>
          <h2>{details.title}</h2>
          <p>{category?.name ?? 'Категория недоступна'}</p>
        </div>
      </div>
      {reviewComment && (
        <Alert title="Комментарий редактора" tone={tone}>
          {reviewComment}
        </Alert>
      )}
      {status === 'approved' && (
        <p>Вещь одобрена и ждёт подходящего аукциона</p>
      )}
      {assignedAuctionId && !publicLotId && (
        <p>Редактор назначил аукцион. Ссылка появится после публикации</p>
      )}
      {publicLotId && (
        <>
          {schedule && schedule.id === assignedAuctionId && (
            <div>
              <strong>{schedule.title}</strong>
              <p>
                Начало ·{' '}
                <DateTime
                  timeZone={schedule.timeZone}
                  value={schedule.startsAt}
                />
              </p>
            </div>
          )}
          <Link href={lotHref(publicLotId)}>Открыть опубликованный лот</Link>
          <Alert>После публикации условия доставки зафиксированы</Alert>
        </>
      )}
      <dl>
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
      </dl>
      <strong>Отправка · {city(details.shippingCityId)}</strong>
      <dl>
        {details.destinations.map(
          ({ destinationCityId, estimatedDays, priceMinor }) => (
            <div key={destinationCityId}>
              <dt>
                {city(destinationCityId)} · {estimatedDays} дн.
              </dt>
              <dd>
                <Money amountMinor={priceMinor} />
              </dd>
            </div>
          ),
        )}
      </dl>
    </Panel>
  )
}
