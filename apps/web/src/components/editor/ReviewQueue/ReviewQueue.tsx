'use client'

import { useState } from 'react'
import { LotGallery } from '../../catalog/LotGallery'
import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { EmptyState } from '../../ui/EmptyState'
import { ErrorState } from '../../ui/ErrorState'
import { Panel } from '../../ui/Panel'
import { Select } from '../../ui/Select'
import { EditorAction, WriteFeedback } from '../EditorAction'
import { ListingTerms } from '../ListingTerms'
import { approvalBlock } from '../utils/terms'
import type {
  Category,
  ListingPreview,
  ListingReviewInput,
  ReviewInput,
  SaleProfile,
  ShippingCity,
  WriteState,
} from '../utils/types'
import styles from '../utils/editor.module.scss'

type ReviewTarget =
  | { kind: 'seller'; profile: SaleProfile }
  | ({ kind: 'listing' } & ListingPreview)
export type ReviewDecision = { id: string; version: number } & (
  | { kind: 'seller'; input: ReviewInput }
  | { kind: 'listing'; input: ListingReviewInput }
)

export type ReviewQueueProps = WriteState & {
  items: ReviewTarget[]
  categories: Category[]
  cities: readonly ShippingCity[]
  onReview: (decision: ReviewDecision) => void
  state?: 'denied' | 'loading' | 'ready'
  onRetry?: () => void
}

function targetOf(item: ReviewTarget) {
  return item.kind === 'seller' ? item.profile : item.listing
}

function nameOf(item: ReviewTarget) {
  return item.kind === 'seller'
    ? item.profile.displayName
    : item.listing.details.title
}

function Review({
  item,
  categories,
  cities,
  onReview,
  isPending,
  error,
  onReloadConflict,
}: ReviewQueueProps & { item: ReviewTarget }) {
  const { id, version } = targetOf(item)
  const title = nameOf(item)
  const [categoryId, setCategoryId] = useState(
    item.kind === 'listing' ? item.listing.details.categoryId : '',
  )

  const [photoStates, setPhotoStates] = useState<
    Record<string, 'ready' | 'failed'>
  >({})

  const [retry, setRetry] = useState(0)
  const hasFailedPhoto =
    item.kind === 'listing' &&
    item.photoUrls.some((url) => photoStates[url] === 'failed')

  const category = categories.find((entry) => entry.id === categoryId)
  const city =
    item.kind === 'seller'
      ? cities.find((entry) => entry.id === item.profile.shippingCityId)
      : null

  let problem: string | undefined

  if (item.kind === 'listing') {
    problem = approvalBlock(item, cities)

    if (
      !problem &&
      (!item.photoUrls.length ||
        item.photoUrls.length !== item.listing.details.photoIds.length ||
        item.photoUrls.some((url) => !url))
    ) {
      problem = 'Проверьте фотографии перед одобрением'
    }

    if (!problem && hasFailedPhoto) {
      problem = 'Не удалось загрузить все фотографии'
    }

    if (
      !problem &&
      item.photoUrls.some((url) => photoStates[url] !== 'ready')
    ) {
      problem = 'Дождитесь загрузки фотографий'
    }

    if (!problem && !category) {
      problem = 'Укажите действующую категорию'
    }
  } else if (!city || !item.profile.acceptsDispatchTerms) {
    problem = 'Проверьте город и согласие с условиями отправки'
  }

  function decide(decision: ReviewInput['decision'], reason?: string) {
    if (isPending || onReloadConflict || (decision === 'approve' && problem)) {
      return
    }

    const input: ReviewInput = reason ? { decision, reason } : { decision }

    if (item.kind === 'seller') {
      onReview({ kind: item.kind, id, version, input })

      return
    }

    onReview({
      kind: item.kind,
      id,
      version,
      input: decision === 'approve' ? { decision, categoryId } : input,
    })
  }

  return (
    <>
      <div className={styles.header}>
        <h2>{title}</h2>
        <Badge tone="warning">На проверке</Badge>
      </div>
      {item.kind === 'seller' ? (
        <dl className={styles.facts}>
          <div>
            <dt>Телефон</dt>
            <dd>{item.profile.phone}</dd>
          </div>
          <div>
            <dt>Город отправки</dt>
            <dd>{city?.name ?? 'Город недоступен'}</dd>
          </div>
          <div>
            <dt>Условия отправки</dt>
            <dd>
              {item.profile.acceptsDispatchTerms ? 'Приняты' : 'Не приняты'}
            </dd>
          </div>
        </dl>
      ) : (
        <div className={styles.grid}>
          <div className={styles.stack}>
            <LotGallery
              key={retry}
              loading="eager"
              title={title}
              photoUrls={item.photoUrls}
              onPhotoStatus={(url, status) =>
                setPhotoStates((previous) =>
                  previous[url] === status
                    ? previous
                    : { ...previous, [url]: status },
                )
              }
            />
            {hasFailedPhoto && (
              <Button
                variant="secondary"
                disabled={isPending || !!onReloadConflict}
                onClick={() => {
                  setPhotoStates({})
                  setRetry((count) => count + 1)
                }}
              >
                Повторить загрузку фото
              </Button>
            )}
          </div>
          <div className={styles.stack}>
            <strong>{item.sellerName}</strong>
            <p>{item.listing.details.description}</p>
            <p>Состояние · {item.listing.details.condition}</p>
            <p>Комплект · {item.listing.details.contents}</p>
            <p>Происхождение · {item.listing.details.provenance}</p>
            <div className={styles.sheet}>
              <ListingTerms details={item.listing.details} cities={cities} />
            </div>
            <Select
              label="Категория"
              value={category?.id ?? ''}
              disabled={isPending || !!onReloadConflict}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              {!category && <option value="">Выберите категорию</option>}
              {categories.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      )}
      {problem && <Alert tone="warning">{problem}</Alert>}
      <WriteFeedback
        isPending={isPending}
        error={error}
        onReloadConflict={onReloadConflict}
      />
      {!onReloadConflict && (
        <div className={styles.actions}>
          <EditorAction
            label="Одобрить"
            isPrimary
            isPending={isPending}
            isDisabled={!!problem}
            requiresReason={false}
            onConfirm={() => decide('approve')}
          >
            <strong>{title}</strong>
            {item.kind === 'listing' && (
              <>
                <p>Категория · {category?.name}</p>
                <ListingTerms details={item.listing.details} cities={cities} />
              </>
            )}
          </EditorAction>
          <EditorAction
            label="Вернуть на уточнение"
            isPending={isPending}
            onConfirm={(reason) => decide('request_changes', reason)}
          >
            <strong>{title}</strong>
            <p>Укажите, что нужно исправить продавцу</p>
          </EditorAction>
          <EditorAction
            label="Отклонить"
            isPending={isPending}
            onConfirm={(reason) => decide('reject', reason)}
          >
            <strong>{title}</strong>
            <p>Причину увидит продавец</p>
          </EditorAction>
        </div>
      )}
    </>
  )
}

export function ReviewQueue(props: ReviewQueueProps) {
  const [selectedId, setSelectedId] = useState<string>()

  if (props.state === 'denied') {
    return (
      <Alert tone="warning" title="Нет доступа">
        Для проверки заявок войдите как редактор и подтвердите второй фактор
      </Alert>
    )
  }

  if (props.state === 'loading') {
    return <Alert>Загружаем заявки</Alert>
  }

  if (props.onRetry) {
    return (
      <ErrorState
        title="Очередь недоступна"
        message="Не удалось загрузить заявки"
        onRetry={props.onRetry}
      />
    )
  }

  const items = props.items.filter((item) =>
    item.kind === 'seller'
      ? item.profile.status === 'pending_review'
      : item.listing.status === 'submitted',
  )

  const current =
    items.find((item) => targetOf(item).id === selectedId) ?? items[0]

  if (!current) {
    return (
      <EmptyState title="Все заявки проверены">
        Здесь появятся новые профили и вещи
      </EmptyState>
    )
  }

  const target = targetOf(current)

  return (
    <Panel className={styles.card}>
      <div className={styles.header}>
        <strong className={styles.number}>
          На рассмотрении · {items.length}
        </strong>
        <small>
          {current.kind === 'listing' ? 'Вещь' : 'Профиль продавца'} · Версия{' '}
          {target.version}
        </small>
      </div>
      {items.length > 1 && (
        <div
          className={styles.actions}
          role="group"
          aria-label="Очередь заявок"
        >
          {items.map((item) => (
            <Button
              key={targetOf(item).id}
              disabled={props.isPending || !!props.onReloadConflict}
              variant="secondary"
              aria-pressed={item === current}
              onClick={() => setSelectedId(targetOf(item).id)}
            >
              {nameOf(item)}
            </Button>
          ))}
        </div>
      )}
      <Review
        key={target.id + '-' + target.version}
        {...props}
        item={current}
      />
    </Panel>
  )
}
