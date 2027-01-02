'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { usePauseClock } from './usePauseClock'
import { useForm, useWatch } from 'react-hook-form'
import type { z } from 'zod'
import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { DateTime } from '../../ui/DateTime'
import { Field } from '../../ui/Field'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import { Select } from '../../ui/Select'
import { EditorAction, WriteFeedback } from '../EditorAction'
import type {
  AuctionSnapshot,
  AuctionTransitionInput,
  BidderReviewInput,
  WriteState,
} from '../utils/types'
import { scheduleSchema } from '../utils/validation'
import styles from '../utils/editor.module.scss'

type ActiveLot = {
  id: string
  title: string
  position: number
  bidder?: { buyerId: string; isBlocked: boolean }
}

export type LiveControlsProps = WriteState & {
  snapshot: AuctionSnapshot
  title: string
  timeZone: string
  lot?: ActiveLot
  onTransition: (input: AuctionTransitionInput) => void
  onBidderReview: (lotId: string, input: BidderReviewInput) => void
}

const pauseReasons = {
  service_outage: 'Общий сбой',
  listing_error: 'Ошибка в карточке лота',
  rule_violation: 'Нарушение правил',
}

export function LiveControls(props: LiveControlsProps) {
  const { snapshot, title, isPending, error, onReloadConflict, lot } = props
  const isPaused = snapshot.status === 'paused'
  const isLive = snapshot.status === 'live'
  const active = snapshot.activeLot
  const versionKey = snapshot.auctionId + '-' + snapshot.auctionVersion

  return (
    <Panel className={styles.card}>
      <div className={styles.header}>
        <small>Пульт редактора · Версия {snapshot.auctionVersion}</small>
        {isLive && <Badge tone="success">Идут торги</Badge>}
        {isPaused && <Badge tone="warning">Пауза</Badge>}
      </div>
      <h2>{title}</h2>
      <WriteFeedback
        isPending={isPending}
        error={error}
        onReloadConflict={onReloadConflict}
      />
      {!onReloadConflict &&
        isLive &&
        (active && lot && active.lotId === lot.id ? (
          <ActiveControls
            key={snapshot.auctionId + '-' + active.lotId}
            {...props}
            lot={lot}
            active={active}
          />
        ) : (
          <Alert tone="warning">Ожидаем актуальную карточку лота</Alert>
        ))}
      {!onReloadConflict && isPaused && (
        <PauseControls key={versionKey} {...props} />
      )}
      {!isLive && !isPaused && (
        <Alert>Управление доступно только во время торгов и паузы</Alert>
      )}
    </Panel>
  )
}

type PauseCode = keyof typeof pauseReasons

function ActiveControls({
  snapshot,
  lot,
  active,
  onTransition,
  onBidderReview,
  isPending,
}: LiveControlsProps & {
  lot: ActiveLot
  active: NonNullable<AuctionSnapshot['activeLot']>
}) {
  const [reasonCode, setCode] = useState<PauseCode>('service_outage')
  const { bidder } = lot
  const name = 'Лот № ' + lot.position + ' · ' + lot.title

  return (
    <>
      <div className={styles.sheet}>
        <h3>{name}</h3>
        <div className={styles.header}>
          <span>Текущая цена</span>
          <strong>
            <Money amountMinor={active.currentPriceMinor} />
          </strong>
        </div>
      </div>
      <Select
        label="Причина остановки"
        value={reasonCode}
        disabled={isPending}
        onChange={(event) => setCode(event.target.value as PauseCode)}
      >
        {Object.entries(pauseReasons).map(([code, text]) => (
          <option value={code} key={code}>
            {text}
          </option>
        ))}
      </Select>
      <EditorAction
        label="Приостановить торги"
        isPending={isPending}
        confirmLabel="Отменить лот и поставить на паузу"
        onConfirm={(reason) =>
          onTransition({
            expectedAuctionVersion: snapshot.auctionVersion,
            expectedActiveLotId: active.lotId,
            action: 'pause',
            reason,
            reasonCode,
          })
        }
      >
        <strong>{name}</strong>
        <p>{pauseReasons[reasonCode]}</p>
        <Alert tone="warning">
          Открытый лот будет отменён. Журнал ставок сохранится
        </Alert>
      </EditorAction>
      {bidder && (
        <div className={styles.row}>
          <div className={styles.header}>
            <strong>Участник · {bidder.buyerId}</strong>
            <Badge tone={bidder.isBlocked ? 'danger' : 'neutral'}>
              {bidder.isBlocked ? 'Заблокирован' : 'Допущен'}
            </Badge>
          </div>
          <p>Решение касается только будущих ставок на этот лот</p>
          <EditorAction
            key={bidder.buyerId + '-' + bidder.isBlocked}
            label={
              bidder.isBlocked ? 'Снять блокировку' : 'Заблокировать участника'
            }
            isPending={isPending}
            onConfirm={(reason) =>
              onBidderReview(active.lotId, {
                buyerId: bidder.buyerId,
                action: bidder.isBlocked ? 'unblock' : 'block',
                reason,
              })
            }
          >
            <strong>{name}</strong>
            <p>Участник · {bidder.buyerId}</p>
            <p>Прежние решения по ставкам сохранятся</p>
          </EditorAction>
        </div>
      )}
    </>
  )
}

function PauseControls({
  snapshot,
  timeZone,
  title,
  isPending,
  onTransition,
}: LiveControlsProps) {
  const { register, control } = useForm<z.input<typeof scheduleSchema>>({
    resolver: zodResolver(scheduleSchema),
    defaultValues: { resumeAt: '' },
  })

  const value = useWatch({ control, name: 'resumeAt' })
  const parsed = scheduleSchema.safeParse({ resumeAt: value })
  const nextTime = parsed.success ? parsed.data.resumeAt : null
  const { now, readNow } = usePauseClock(
    snapshot.serverNow,
    nextTime,
    snapshot.resumeAt,
  )

  const isFuture = nextTime !== null && Date.parse(nextTime) > now
  const canResume = !snapshot.resumeAt || now >= Date.parse(snapshot.resumeAt)
  const expected = {
    expectedActiveLotId: null,
    expectedAuctionVersion: snapshot.auctionVersion,
  }

  function schedule(reason: string, resumeAt: string | null) {
    // Таймер вкладки может задержаться до самого нажатия кнопки.
    if (resumeAt && Date.parse(resumeAt) <= readNow()) {
      return
    }

    onTransition({
      ...expected,
      action: 'schedule_resume',
      reasonCode: 'schedule_updated',
      reason,
      resumeAt,
    })
  }

  return (
    <>
      <Alert tone="warning" title="Торги приостановлены">
        {snapshot.resumeAt ? (
          <>
            Продолжение ·{' '}
            <DateTime timeZone={timeZone} value={snapshot.resumeAt} />
          </>
        ) : (
          'Время продолжения пока неизвестно'
        )}
      </Alert>
      <p>
        Объявление времени не запускает торги. Очередь продолжит редактор
        вручную
      </p>
      <Field
        label="Новое время в UTC"
        error={value && !isFuture ? 'Укажите время позже текущего' : undefined}
      >
        {(field) => (
          <input
            type="datetime-local"
            disabled={isPending}
            {...field}
            {...register('resumeAt')}
          />
        )}
      </Field>
      <div className={styles.actions}>
        <EditorAction
          key={value}
          label="Объявить время"
          isDisabled={!isFuture}
          isPending={isPending}
          onConfirm={(reason) => schedule(reason, nextTime)}
        >
          <strong>{title}</strong>
          <DateTime timeZone={timeZone} value={nextTime} />
          <p>Аукцион останется на паузе</p>
        </EditorAction>
        {snapshot.resumeAt && (
          <EditorAction
            label="Снять время"
            isPending={isPending}
            onConfirm={(reason) => schedule(reason, null)}
          >
            <strong>{title}</strong>
            <p>
              Участники увидят, что время продолжения пока неизвестно. Пауза
              сохранится
            </p>
          </EditorAction>
        )}
      </div>
      {!canResume && <p>Возобновить торги можно с объявленного времени</p>}
      <EditorAction
        label="Возобновить торги"
        isPrimary
        isDisabled={!canResume}
        isPending={isPending}
        onConfirm={(reason) =>
          onTransition({
            ...expected,
            action: 'resume',
            reasonCode: 'service_restored',
            reason,
          })
        }
      >
        <strong>{title}</strong>
        <p>Откроется следующий лот. Если очередь пуста, аукцион завершится</p>
      </EditorAction>
    </>
  )
}
