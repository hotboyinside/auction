'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { DateTime } from '../../ui/DateTime'
import { Field } from '../../ui/Field'
import { FieldGroup } from '../../ui/FieldGroup'
import { Input } from '../../ui/Input'
import { Panel } from '../../ui/Panel'
import { Select } from '../../ui/Select'
import { Textarea } from '../../ui/Textarea'
import { WriteFeedback } from '../EditorAction'
import type {
  AuctionDraft,
  AuctionDraftInput,
  WriteState,
} from '../utils/types'
import { utcDateTime } from '../utils/validation'
import styles from '../utils/editor.module.scss'
import {
  auctionTimeZone,
  settingsSchema,
  type SettingsInput,
  type SettingsValues,
} from './AuctionSettings.schema'
import layout from './AuctionSettings.module.scss'

export type AuctionSettingsProps = WriteState & {
  draft?: AuctionDraft
  defaults: SettingsValues
  timeZones: readonly string[]
  onSave: (input: AuctionDraftInput, version: number | null) => void
}

function fromDraft({
  title,
  description,
  timeZone,
  startsAt,
  rules,
}: AuctionDraftInput): SettingsValues {
  return {
    title,
    description,
    timeZone,
    startsAt: new Date(startsAt).toISOString().slice(0, -1),
    rules: {
      initialDurationSeconds: String(rules.initialDurationSeconds),
      extensionWindowSeconds: String(rules.extensionWindowSeconds),
      maximumDurationSeconds: String(rules.maximumDurationSeconds),
    },
  }
}

export function AuctionSettings(props: AuctionSettingsProps) {
  const { draft, onReloadConflict, isPending } = props

  if (draft?.status === 'published') {
    return <Alert>После публикации настройки аукциона зафиксированы</Alert>
  }

  if (onReloadConflict) {
    return (
      <WriteFeedback
        onReloadConflict={onReloadConflict}
        isPending={isPending}
      />
    )
  }

  const key = draft ? draft.id + '-' + draft.version : 'new'

  return <SettingsForm key={key} {...props} />
}

function SettingsForm({
  draft,
  defaults,
  timeZones,
  isPending,
  error,
  onSave,
}: AuctionSettingsProps) {
  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SettingsValues, unknown, SettingsInput>({
    resolver: zodResolver(settingsSchema),
    defaultValues: draft ? fromDraft(draft.details) : defaults,
  })

  const [start, zone] = useWatch({ control, name: ['startsAt', 'timeZone'] })
  const startsAt = utcDateTime.safeParse(start)
  const timeZone = auctionTimeZone.safeParse(zone)
  const savedZone = draft?.details.timeZone ?? defaults.timeZone
  const options =
    savedZone && !timeZones.includes(savedZone)
      ? [savedZone, ...timeZones]
      : timeZones

  function save(values: SettingsInput) {
    if (!isPending) {
      onSave(
        { ...values, listings: draft?.details.listings ?? [] },
        draft?.version ?? null,
      )
    }
  }

  return (
    <Panel className={styles.card}>
      <form className={layout.form} onSubmit={handleSubmit(save)} noValidate>
        <h2>{draft ? 'Настройки аукциона' : 'Новый аукцион'}</h2>
        <div className={layout.details}>
          <FieldGroup legend="Подборка" disabled={isPending}>
            <Input
              label="Название"
              {...register('title')}
              error={errors.title?.message}
            />
            <Textarea
              label="Описание"
              {...register('description')}
              error={errors.description?.message}
            />
          </FieldGroup>
          <FieldGroup legend="Начало торгов" disabled={isPending}>
            <Field label="Дата и время в UTC" error={errors.startsAt?.message}>
              {(field) => (
                <input
                  {...field}
                  type="datetime-local"
                  {...register('startsAt')}
                />
              )}
            </Field>
            <Select
              label="Часовой пояс аукциона"
              {...register('timeZone')}
              error={errors.timeZone?.message}
            >
              <option value="">Выберите часовой пояс</option>
              {options.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </Select>
            {startsAt.success && timeZone.success && (
              <div className={styles.sheet}>
                <small>По времени аукциона</small>
                <strong>
                  <DateTime value={startsAt.data} timeZone={timeZone.data} />
                </strong>
              </div>
            )}
          </FieldGroup>
        </div>
        <FieldGroup legend="Таймер лота" disabled={isPending}>
          <div className={layout.timers}>
            <Input
              label="На старте, сек"
              inputMode="numeric"
              {...register('rules.initialDurationSeconds')}
              error={errors.rules?.initialDurationSeconds?.message}
            />
            <Input
              label="Продление, сек"
              inputMode="numeric"
              {...register('rules.extensionWindowSeconds')}
              error={errors.rules?.extensionWindowSeconds?.message}
            />
            <Input
              label="Максимум, сек"
              inputMode="numeric"
              {...register('rules.maximumDurationSeconds')}
              error={errors.rules?.maximumDurationSeconds?.message}
            />
          </div>
        </FieldGroup>
        <div className={styles.header}>
          <p>
            {draft
              ? 'Состав и порядок лотов сохранятся'
              : 'Лоты можно добавить после создания черновика'}
          </p>
          <Button
            type="submit"
            isLoading={isPending}
            loadingLabel={draft ? 'Сохраняем' : 'Создаём'}
          >
            {draft ? 'Сохранить настройки' : 'Создать черновик'}
          </Button>
        </div>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Panel>
  )
}
