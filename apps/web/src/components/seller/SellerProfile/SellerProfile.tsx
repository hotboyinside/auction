'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useId, type Ref } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useSaveFocus } from '../../../hooks/useSaveFocus'
import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { FormDescription } from '../../ui/Field'
import { Input } from '../../ui/Input'
import { Panel } from '../../ui/Panel'
import { Select } from '../../ui/Select'
import { Switch } from '../../ui/Switch'
import type {
  SaleProfile,
  SaleProfileInput,
  ShippingCity,
  WriteState,
} from '../utils/types'
import { profileSchema, type ProfileValues } from './SellerProfile.schema'
import styles from './SellerProfile.module.scss'

export type SellerProfileProps = WriteState & {
  profile: SaleProfile | null
  cities: readonly ShippingCity[]
  onSave: (input: SaleProfileInput, version: number | null) => void
}

const statuses = {
  approved: ['Допуск получен', 'success'],
  pending_review: ['Профиль на проверке', 'warning'],
  changes_requested: ['Нужно уточнение', 'warning'],
  rejected: ['В допуске отказано', 'danger'],
} as const

function ProfileForm({
  profile,
  cities,
  onSave,
  isPending,
  error,
  onReloadConflict,
  statusRef,
}: SellerProfileProps & { statusRef: Ref<HTMLDivElement> }) {
  const hint = useId()
  const {
    register,
    control,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<ProfileValues, unknown, SaleProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      displayName: profile?.displayName ?? '',
      phone: profile?.phone ?? '',
      shippingCityId: profile?.shippingCityId ?? '',
      acceptsDispatchTerms: profile?.acceptsDispatchTerms ?? false,
    },
  })

  const values = useWatch({ control })
  const hasContactChanged =
    profile &&
    (profile.phone !== values.phone?.trim() ||
      profile.displayName !== values.displayName?.trim())

  const shouldReview = profile?.status !== 'approved' || hasContactChanged
  const isUnchanged =
    profile &&
    !hasContactChanged &&
    profile.shippingCityId === values.shippingCityId &&
    profile.acceptsDispatchTerms === values.acceptsDispatchTerms

  const isDisabled = isPending || !!onReloadConflict
  const canSave =
    !isDisabled &&
    !isUnchanged &&
    !!values.acceptsDispatchTerms &&
    cities.length > 0

  const status = profile && statuses[profile.status]

  function save(input: SaleProfileInput) {
    if (canSave) {
      onSave(input, profile?.version ?? null)
    }
  }

  return (
    <Panel className={styles.profile}>
      <h2>Профиль продавца</h2>
      {status && (
        <div
          ref={statusRef}
          role="status"
          aria-label="Статус профиля"
          tabIndex={-1}
        >
          <Badge tone={status[1]}>{status[0]}</Badge>
        </div>
      )}
      {profile?.reviewComment && (
        <Alert tone="warning" title="Комментарий редактора">
          {profile.reviewComment}
        </Alert>
      )}
      <form noValidate onSubmit={handleSubmit(save)}>
        <Input
          {...register('displayName')}
          label="Имя продавца"
          autoComplete="name"
          disabled={isDisabled}
          error={errors.displayName?.message}
        />
        <Input
          {...register('phone')}
          type="tel"
          label="Телефон"
          autoComplete="tel"
          disabled={isDisabled}
          error={errors.phone?.message}
        />
        <div>
          <FormDescription id={hint}>
            Этот город подставляется только для новых вещей. Смена города
            сохраняет допуск и условия существующих заявок
          </FormDescription>
          <Select
            {...register('shippingCityId')}
            label="Город отправки по умолчанию"
            aria-describedby={hint}
            disabled={isDisabled || !cities.length}
            error={errors.shippingCityId?.message}
          >
            <option value="">Выберите город</option>
            {cities.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </div>
        {!cities.length && (
          <Alert tone="warning">Для сохранения нужен справочник городов</Alert>
        )}
        <Switch
          isPressed={!!values.acceptsDispatchTerms}
          disabled={isDisabled}
          onPressedChange={(value) =>
            setValue('acceptsDispatchTerms', value, { shouldValidate: true })
          }
        >
          Готов отправлять посылки за свой счёт в течение трёх рабочих дней
          после оплаты
        </Switch>
        {!values.acceptsDispatchTerms && (
          <p>Подтвердите готовность отправлять вещи для подачи профиля</p>
        )}
        {shouldReview && (
          <Alert tone="warning">
            {profile?.status === 'approved' &&
              'При изменении имени или телефона редактор проверит профиль заново. '}
            Новые вещи можно подавать после одобрения профиля. Прежние продажи
            останутся доступны
          </Alert>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
        {onReloadConflict ? (
          <>
            <Alert tone="warning">
              Профиль изменился. Обновите данные и проверьте их перед
              сохранением
            </Alert>
            <Button
              isLoading={isPending}
              loadingLabel="Обновляем"
              onClick={() => onReloadConflict()}
            >
              Обновить профиль
            </Button>
          </>
        ) : (
          <Button type="submit" isLoading={isPending} disabled={!canSave}>
            {shouldReview ? 'Отправить на проверку' : 'Сохранить город'}
          </Button>
        )}
      </form>
    </Panel>
  )
}

export function SellerProfile(props: SellerProfileProps) {
  const { target, requestFocus } = useSaveFocus<HTMLDivElement>(
    props.profile,
    !!props.isPending,
    !!props.error || !!props.onReloadConflict,
  )

  return (
    <ProfileForm
      key={props.profile?.id + '-' + props.profile?.version}
      {...props}
      statusRef={target}
      onSave={(input, version) => {
        requestFocus()
        props.onSave(input, version)
      }}
    />
  )
}
