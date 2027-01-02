'use client'

import { listingLimits } from '@auction/api-client/limits'
import { zodResolver } from '@hookform/resolvers/zod'
import { useLayoutEffect, useRef, useState, type Ref } from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { useSaveFocus } from '../../../hooks/useSaveFocus'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { FieldGroup } from '../../ui/FieldGroup'
import { Input } from '../../ui/Input'
import { Panel } from '../../ui/Panel'
import { Select } from '../../ui/Select'
import { Textarea } from '../../ui/Textarea'
import {
  ListingPhotos,
  photoIssue,
  type ListingPhotosProps,
} from '../ListingPhotos'
import { ListingStatus, type ListingStatusProps } from '../ListingStatus'
import type {
  Listing,
  ListingInput,
  SaleProfile,
  WriteState,
} from '../utils/types'
import {
  deliveryChanged,
  listingSchema,
  listingValues,
  type ListingValues,
} from './ListingForm.schema'
import styles from './ListingForm.module.scss'

export type ListingFormProps = Omit<ListingStatusProps, 'listing' | 'photo'> &
  Omit<WriteState, 'isPending'> & {
    profile: SaleProfile
    listing: Listing | null
    photoEditor: Omit<
      ListingPhotosProps,
      'attachedPhotoIds' | 'validationError'
    >
    pending?: 'save' | 'submit' | 'reload'
    onSave: (input: ListingInput, version: number | null) => void
    onSubmit: (listingId: string, version: number) => void
  }

type ListingProps = {
  props: ListingFormProps
  actionRef: Ref<HTMLButtonElement>
}

const descriptions = [
  ['description', 'Описание'],
  ['condition', 'Состояние и дефекты'],
  ['contents', 'Комплект'],
  ['provenance', 'Происхождение'],
] as const

const blankRoute = { destinationCityId: '', priceMinor: '', estimatedDays: '' }

function Editor({
  props,
  actionRef,
  isDeliveryOnly,
}: ListingProps & { isDeliveryOnly: boolean }) {
  const {
    listing,
    profile,
    categories,
    cities,
    pending,
    onSave,
    onSubmit,
    error,
    photoEditor,
  } = props

  const details = listing?.details
  const initialCity = details?.shippingCityId ?? profile.shippingCityId
  const {
    register,
    control,
    setFocus,
    setValue,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<ListingValues, unknown, ListingInput>({
    resolver: zodResolver(listingSchema),
    defaultValues: details
      ? listingValues(details)
      : {
          shippingCityId: initialCity,
          destinations: [blankRoute],
          photoIds: [],
        },
  })

  const { fields, append, remove, move } = useFieldArray({
    control,
    name: 'destinations',
  })

  const pendingRouteFocus = useRef<number | null>(null)

  useLayoutEffect(() => {
    const index = pendingRouteFocus.current

    if (index !== null) {
      pendingRouteFocus.current = null
      setFocus(`destinations.${index}.destinationCityId`)
    }
  }, [fields, setFocus])

  const values = useWatch({ control })

  // После первой отправки перепроверяем только связанные поля с введёнными данными.
  const cityFields = fields.flatMap((_, index) =>
    values.destinations?.[index]?.destinationCityId
      ? [`destinations.${index}.destinationCityId` as const]
      : [],
  )

  const rateFields = fields.flatMap((_, index) =>
    values.destinations?.[index]?.priceMinor
      ? [`destinations.${index}.priceMinor` as const]
      : [],
  )

  const parsed = isDeliveryOnly && listingSchema.safeParse(values)
  const isDeliveryUnchanged = !!(
    details &&
    parsed &&
    parsed.success &&
    !deliveryChanged(details, parsed.data)
  )

  const photoIds = photoEditor.photos.map(({ id }) => id)
  const havePhotosChanged =
    details &&
    (details.photoIds.length !== photoIds.length ||
      photoIds.some((id, i) => id !== details.photoIds[i]))

  const hasInvalidPhotos =
    !isDeliveryOnly &&
    (!!photoEditor.error ||
      photoEditor.isUploading ||
      photoEditor.photos.some((photo) =>
        photoIssue(photo, photoEditor.nowMs, details?.photoIds),
      ))

  const canSave =
    !pending &&
    !isDeliveryUnchanged &&
    !hasInvalidPhotos &&
    !!cities.length &&
    (isDeliveryOnly || !!categories.length)

  const canSubmit =
    canSave && !isDeliveryOnly && !isDirty && !havePhotosChanged && !!listing

  const saveLabel = isDeliveryOnly
    ? 'Сохранить и отправить на проверку'
    : 'Сохранить'

  function save(input: ListingInput) {
    if (!canSave) {
      return
    }

    if (isDeliveryOnly && details) {
      if (deliveryChanged(details, input)) {
        onSave(
          {
            ...details,
            shippingCityId: input.shippingCityId,
            destinations: input.destinations,
          },
          listing?.version ?? null,
        )
      }

      return
    }

    onSave(input, listing?.version ?? null)
  }

  return (
    <Panel>
      <form
        noValidate
        className={styles.form}
        onSubmit={(event) => {
          if (!isDeliveryOnly) {
            setValue('photoIds', photoIds)
          }

          void handleSubmit(save)(event)
        }}
      >
        {!isDeliveryOnly && (
          <>
            {listing?.reviewComment && (
              <Alert tone="warning" title="Нужно уточнение">
                {listing.reviewComment}
              </Alert>
            )}
            <FieldGroup
              legend={listing ? 'Черновик вещи' : 'Новая вещь'}
              disabled={!!pending}
            >
              <Input
                label="Название"
                {...register('title')}
                error={errors.title?.message}
              />
              <Select
                label="Категория"
                {...register('categoryId')}
                error={errors.categoryId?.message}
              >
                <option value="">Выберите категорию</option>
                {categories.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Select>
              {descriptions.map(([key, label]) => (
                <Textarea
                  key={key}
                  label={label}
                  {...register(key)}
                  error={errors[key]?.message}
                  rows={3}
                />
              ))}
              <div className={styles.pair}>
                <Input
                  label="Стартовая цена, ₽"
                  inputMode="decimal"
                  {...register('startPriceMinor', {
                    deps: ['bidStepMinor', ...rateFields],
                  })}
                  error={errors.startPriceMinor?.message}
                />
                <Input
                  label="Шаг ставки, ₽"
                  inputMode="decimal"
                  {...register('bidStepMinor')}
                  error={errors.bidStepMinor?.message}
                />
              </div>
            </FieldGroup>
            <ListingPhotos
              {...photoEditor}
              attachedPhotoIds={details?.photoIds}
              disabled={!!pending || photoEditor.disabled}
              validationError={
                (!photoIds.length && errors.photoIds?.message) ||
                errors.photoIds?.root?.message
              }
            />
          </>
        )}
        <FieldGroup legend="Доставка до ПВЗ" disabled={!!pending}>
          {isDeliveryOnly && (
            <Alert tone="warning">
              Изменения сразу отправятся на повторную проверку. До нового
              одобрения вещь не попадёт в публикацию
            </Alert>
          )}
          <Select
            label="Город отправки вещи"
            autoFocus={isDeliveryOnly}
            hint="Не меняет город в профиле"
            {...register('shippingCityId')}
            error={errors.shippingCityId?.message}
          >
            <option value="">Выберите город</option>
            {cities.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
          {values.shippingCityId !== initialCity && (
            <Alert tone="warning">
              Проверьте направления, цены и сроки из нового города
            </Alert>
          )}
          {fields.map((field, index) => {
            const issues = errors.destinations?.[index]
            const label = 'Направление ' + (index + 1)

            return (
              <FieldGroup
                key={field.id}
                legend={label}
                className={styles.route}
              >
                <Select
                  label="Город получения"
                  {...register(`destinations.${index}.destinationCityId`, {
                    deps: cityFields,
                  })}
                  error={issues?.destinationCityId?.message}
                >
                  <option value="">Выберите город</option>
                  {cities.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </Select>
                <div className={styles.pair}>
                  <Input
                    label="Тариф, ₽"
                    inputMode="decimal"
                    {...register(`destinations.${index}.priceMinor`)}
                    error={issues?.priceMinor?.message}
                  />
                  <Input
                    label="Срок, дней"
                    inputMode="numeric"
                    {...register(`destinations.${index}.estimatedDays`)}
                    error={issues?.estimatedDays?.message}
                  />
                </div>
                {fields.length > listingLimits.minRoutes && (
                  <div className={styles.actions}>
                    {index > 0 && (
                      <Button
                        variant="secondary"
                        aria-label={
                          'Переместить направление ' + (index + 1) + ' выше'
                        }
                        onClick={() => {
                          pendingRouteFocus.current = index - 1
                          move(index, index - 1)
                        }}
                      >
                        Выше
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      aria-label={'Удалить направление ' + (index + 1)}
                      onClick={() => {
                        pendingRouteFocus.current = Math.min(
                          index,
                          fields.length - 2,
                        )
                        remove(index)
                      }}
                    >
                      Удалить
                    </Button>
                  </div>
                )}
              </FieldGroup>
            )
          })}
          {fields.length < listingLimits.maxRoutes && (
            <Button variant="secondary" onClick={() => append(blankRoute)}>
              Добавить направление
            </Button>
          )}
        </FieldGroup>
        {(!cities.length || (!isDeliveryOnly && !categories.length)) && (
          <Alert tone="warning">
            Для сохранения нужны справочники городов и категорий
          </Alert>
        )}
        {isDeliveryUnchanged && (
          <p>
            Измените город, направления, тариф или срок. Порядок направлений не
            влияет на проверку
          </p>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
        <Button
          type="submit"
          disabled={!canSave}
          variant={canSubmit ? 'secondary' : 'primary'}
          isLoading={pending === 'save'}
          loadingLabel="Сохраняем"
        >
          {saveLabel}
        </Button>
        {!isDeliveryOnly && listing && (
          <>
            {!canSubmit && !pending && (
              <p>
                {photoEditor.error
                  ? 'Выберите другое фото или пропустите файл в разделе «Фотографии»'
                  : 'Перед подачей сохраните изменения и дождитесь проверки фото'}
              </p>
            )}
            <Button
              ref={actionRef}
              disabled={!canSubmit}
              isLoading={pending === 'submit'}
              onClick={() => onSubmit(listing.id, listing.version)}
            >
              Подать на проверку
            </Button>
          </>
        )}
      </form>
    </Panel>
  )
}

function Listing({ props, actionRef }: ListingProps) {
  const { listing, profile, photoEditor, pending, onReloadConflict } = props
  const [isEditing, setIsEditing] = useState(false)
  const isDeliveryOnly =
    listing?.status === 'approved' || listing?.status === 'submitted'

  const canEdit =
    !listing ||
    listing.status === 'draft' ||
    listing.status === 'changes_requested'

  const isApproved = profile.status === 'approved'
  const shouldShowSummary = !canEdit || !isApproved || !!onReloadConflict
  const cover = photoEditor.photos.find(
    ({ id }) => id === listing?.details.photoIds[0],
  )

  return (
    <div className={styles.stack}>
      {shouldShowSummary && listing && (
        <ListingStatus
          {...props}
          listing={listing}
          photo={cover?.src ?? null}
        />
      )}
      {!isApproved && (
        <Alert tone="warning">
          Для работы с заявкой нужен одобренный профиль. Прежние продажи
          доступны
        </Alert>
      )}
      {onReloadConflict && (
        <>
          <Alert tone="warning">
            Заявка изменилась. Обновите её и проверьте условия перед сохранением
          </Alert>
          <Button
            onClick={() => onReloadConflict()}
            isLoading={pending === 'reload'}
            loadingLabel="Обновляем"
          >
            Обновить заявку
          </Button>
        </>
      )}
      {isApproved &&
        !onReloadConflict &&
        (canEdit || isDeliveryOnly) &&
        (isDeliveryOnly && !isEditing ? (
          <Button ref={actionRef} onClick={() => setIsEditing(true)}>
            Изменить доставку
          </Button>
        ) : (
          <Editor
            props={props}
            actionRef={actionRef}
            isDeliveryOnly={isDeliveryOnly}
          />
        ))}
    </div>
  )
}

export function ListingForm(props: ListingFormProps) {
  const { target, requestFocus } = useSaveFocus<HTMLButtonElement>(
    props.listing,
    !!props.pending,
    !!props.error || !!props.onReloadConflict,
  )

  return (
    <Listing
      key={props.listing?.id + '-' + props.listing?.version}
      actionRef={target}
      props={{
        ...props,
        onSave(input, version) {
          requestFocus()
          props.onSave(input, version)
        },
        onSubmit(id, version) {
          requestFocus()
          props.onSubmit(id, version)
        },
      }}
    />
  )
}
