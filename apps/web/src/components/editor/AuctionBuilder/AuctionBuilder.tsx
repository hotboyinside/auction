'use client'

import { auctionLimits } from '@auction/api-client/limits'
import { useLayoutEffect, useRef, useState } from 'react'
import { LotPhoto } from '../../catalog/LotPhoto'
import { ChevronDownIcon } from '../../icons/ChevronDownIcon'
import { ChevronUpIcon } from '../../icons/ChevronUpIcon'
import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { DateTime } from '../../ui/DateTime'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import { EditorAction, WriteFeedback } from '../EditorAction'
import { ListingTerms } from '../ListingTerms'
import { approvalBlock } from '../utils/terms'
import type {
  AuctionDraft,
  AuctionDraftInput,
  ListingPreview,
  ShippingCity,
  WriteState,
} from '../utils/types'
import styles from '../utils/editor.module.scss'
import layout from './AuctionBuilder.module.scss'

export type AuctionBuilderProps = WriteState & {
  draft: AuctionDraft
  inventory: ListingPreview[]
  cities: readonly ShippingCity[]
  nowMs: number
  onSave: (input: AuctionDraftInput, version: number) => void
  onPublish: (input: { sellerTermsConfirmed: true }, version: number) => void
}

export function AuctionBuilder(props: AuctionBuilderProps) {
  return (
    <Composition key={props.draft.id + '-' + props.draft.version} {...props} />
  )
}

function Composition({
  draft,
  inventory,
  cities,
  nowMs,
  onSave,
  onPublish,
  isPending,
  error,
  onReloadConflict,
}: AuctionBuilderProps) {
  const { details, version } = draft
  const [rows, setRows] = useState(details.listings)
  const [notice, setNotice] = useState('')
  const isPublished = draft.status === 'published'
  const isLocked = !!(isPending || onReloadConflict || isPublished)
  const hasChanges =
    rows.length !== details.listings.length ||
    rows.some(
      ({ id, version }, index) =>
        id !== details.listings[index]?.id ||
        version !== details.listings[index]?.version,
    )

  const available = inventory.filter(
    (item) =>
      item.listing.status === 'approved' &&
      !rows.some((row) => row.id === item.listing.id) &&
      !approvalBlock(item, cities),
  )

  const selected = rows.map(({ id, version }) => {
    const item = inventory.find((entry) => entry.listing.id === id)
    const isStale = item?.listing.version !== version
    const canSelect =
      item?.listing.status === 'approved' && !approvalBlock(item, cities)

    return { id, item, isStale, canSelect }
  })

  const hasInvalid = selected.some((entry) => !entry.canSelect || entry.isStale)
  const isTooLate = nowMs >= Date.parse(details.startsAt)
  const canPublish =
    !hasInvalid && !isTooLate && !isLocked && !hasChanges && rows.length > 0

  const movedButton = useRef<HTMLButtonElement | null>(null)

  useLayoutEffect(() => {
    const button = movedButton.current
    movedButton.current = null

    if (button?.disabled) {
      button.parentElement
        ?.querySelector<HTMLButtonElement>('button[data-move]:enabled')
        ?.focus()
    } else {
      button?.focus()
    }
  }, [rows])

  function move(index: number, offset: number, button: HTMLButtonElement) {
    const next = rows.slice()
    const destination = index + offset
    const row = next[index]

    if (isLocked || !row || !next[destination]) {
      return
    }

    next.splice(index, 1)
    next.splice(destination, 0, row)
    movedButton.current = button
    setRows(next)
    setNotice(
      'Позиция ' +
        (destination + 1) +
        ' · ' +
        (selected[index]?.item?.listing.details.title ?? 'Вещь недоступна'),
    )
  }

  return (
    <Panel className={styles.card}>
      <div className={styles.header}>
        <Badge tone={isPublished ? 'success' : 'neutral'}>
          {isPublished ? 'Опубликован' : 'Черновик'}
        </Badge>
        <DateTime timeZone={details.timeZone} value={details.startsAt} />
      </div>
      <h2>{details.title}</h2>
      <p>Порядок показа · {rows.length}</p>
      {!rows.length && (
        <Alert>Добавьте одобренные вещи, чтобы опубликовать аукцион</Alert>
      )}
      <ol className={styles.list} aria-label="Порядок лотов">
        {selected.map(({ item, id, isStale, canSelect }, index) => {
          const listing = item?.listing
          const name = listing?.details.title ?? 'Вещь недоступна'

          return (
            <li key={id} className={styles.row}>
              <div className={layout.entry}>
                <span className={styles.number}>№ {index + 1}</span>
                <LotPhoto
                  className={layout.thumb}
                  src={item?.photoUrls[0] ?? null}
                  alt=""
                />
                <div>
                  <strong>{name}</strong>
                  {listing && (
                    <p>
                      Старт{' '}
                      <Money amountMinor={listing.details.startPriceMinor} /> ·
                      шаг <Money amountMinor={listing.details.bidStepMinor} />
                    </p>
                  )}
                </div>
                {!isPublished && (
                  <div className={layout.tools}>
                    <Button
                      variant="secondary"
                      disabled={isLocked || index === 0}
                      aria-label={'Выше · ' + name}
                      data-move
                      onClick={(event) => move(index, -1, event.currentTarget)}
                    >
                      <ChevronUpIcon size={20} />
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={isLocked || index === rows.length - 1}
                      aria-label={'Ниже · ' + name}
                      data-move
                      onClick={(event) => move(index, 1, event.currentTarget)}
                    >
                      <ChevronDownIcon size={20} />
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={isLocked}
                      aria-label={'Убрать · ' + name}
                      onClick={() => {
                        setRows(rows.filter((row) => row.id !== id))
                        setNotice('Убрано · ' + name)
                      }}
                    >
                      Убрать
                    </Button>
                  </div>
                )}
              </div>
              {listing && (
                <details className={layout.terms}>
                  <summary>Условия · {item.sellerName}</summary>
                  <ListingTerms details={listing.details} cities={cities} />
                </details>
              )}
              {!isPublished && !canSelect && (
                <Alert tone="warning">
                  Вещь недоступна для публикации. Уберите её из подборки или
                  обновите данные
                </Alert>
              )}
              {!isPublished && isStale && canSelect && listing && (
                <>
                  <Alert tone="warning">
                    Условия изменились. Проверьте новую версию вещи
                  </Alert>
                  <EditorAction
                    key={listing.version}
                    label="Проверить изменения"
                    requiresReason={false}
                    isPending={isLocked}
                    confirmLabel="Принять новую версию"
                    onConfirm={() =>
                      setRows(
                        rows.map((row) =>
                          row.id === id
                            ? { id, version: listing.version }
                            : row,
                        ),
                      )
                    }
                  >
                    <strong>{name}</strong>
                    <ListingTerms details={listing.details} cities={cities} />
                  </EditorAction>
                </>
              )}
            </li>
          )
        })}
      </ol>
      <span className={layout.notice} role="status">
        {notice}
      </span>
      {!isPublished && available.length > 0 && (
        <div className={styles.sheet}>
          <strong>Одобрены и свободны</strong>
          {available.map(({ listing }) => (
            <div key={listing.id} className={styles.header}>
              <span>{listing.details.title}</span>
              <Button
                variant="secondary"
                disabled={isLocked || rows.length >= auctionLimits.maxListings}
                aria-label={'Добавить · ' + listing.details.title}
                onClick={() => {
                  setRows([
                    ...rows,
                    { id: listing.id, version: listing.version },
                  ])
                  setNotice('Добавлено · ' + listing.details.title)
                }}
              >
                Добавить
              </Button>
            </div>
          ))}
          {rows.length >= auctionLimits.maxListings && (
            <p>Достигнут лимит · {auctionLimits.maxListings} лотов</p>
          )}
        </div>
      )}
      <WriteFeedback
        isPending={isPending}
        error={error}
        onReloadConflict={onReloadConflict}
      />
      {!isPublished && !onReloadConflict && (
        <>
          {isTooLate && (
            <Alert tone="warning">
              Время начала уже прошло. Измените дату в настройках
            </Alert>
          )}
          {hasChanges && (
            <p>Перед публикацией сохраните состав и порядок лотов</p>
          )}
          <div className={styles.actions}>
            <Button
              variant="secondary"
              isLoading={isPending}
              disabled={!hasChanges || hasInvalid}
              onClick={() => onSave({ ...details, listings: rows }, version)}
            >
              Сохранить порядок
            </Button>
            <EditorAction
              label="Опубликовать"
              isPrimary
              isDisabled={!canPublish}
              requiresReason={false}
              confirmLabel="Условия сверены, опубликовать"
              onConfirm={() =>
                onPublish({ sellerTermsConfirmed: true }, version)
              }
            >
              <h3>{details.title}</h3>
              <DateTime timeZone={details.timeZone} value={details.startsAt} />
              <p>
                Подтвердите, что сверили наличие, цены, шаг и доставку с каждым
                продавцом. После публикации изменить их нельзя
              </p>
              {selected.map(
                ({ item }, index) =>
                  item && (
                    <div key={item.listing.id} className={styles.sheet}>
                      <strong>
                        № {index + 1} · {item.listing.details.title}
                      </strong>
                      <ListingTerms
                        details={item.listing.details}
                        cities={cities}
                      />
                    </div>
                  ),
              )}
            </EditorAction>
          </div>
        </>
      )}
    </Panel>
  )
}
