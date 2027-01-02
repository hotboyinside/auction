'use client'

import { listingLimits, listingPhotoLimits } from '@auction/api-client/limits'
import { useLayoutEffect, useRef } from 'react'
import { LotPhoto } from '../../catalog/LotPhoto'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { FieldGroup } from '../../ui/FieldGroup'
import type { UploadStatus } from '../utils/types'
import styles from './ListingPhotos.module.scss'

export type ListingPhoto = Pick<UploadStatus, 'id' | 'status'> & {
  src: string | null
  expiresAt?: string
}
export type ListingPhotosProps = {
  photos: readonly ListingPhoto[]
  attachedPhotoIds?: readonly string[]
  nowMs: number
  isUploading?: boolean
  disabled?: boolean
  error?: string
  validationError?: string
  onErrorChange: (error?: string) => void
  onUpload: (file: File) => void
  onChange: (photos: ListingPhoto[]) => void
}
const { minPhotos, maxPhotos } = listingLimits
const { maxFileBytes, maxFileMiB, maxMegapixels } = listingPhotoLimits
const fileRequirements = `JPEG, PNG или WebP до ${maxFileMiB} МиБ`
const formats = ['image/jpeg', 'image/png', 'image/webp']

export function photoIssue(
  photo: ListingPhoto,
  nowMs: number,
  attachedPhotoIds?: readonly string[],
) {
  // Истечение загрузки блокирует только новую привязку к вещи.
  if (
    photo.expiresAt &&
    !attachedPhotoIds?.includes(photo.id) &&
    Date.parse(photo.expiresAt) <= nowMs
  ) {
    return 'Срок загрузки истёк. Удалите фото и загрузите заново'
  }

  if (photo.status === 'rejected') {
    return 'Фото отклонено. Удалите его и выберите другой файл'
  }

  if (photo.status === 'processing') {
    return 'Проверяем фото'
  }
}

export function ListingPhotos({
  photos,
  attachedPhotoIds,
  nowMs,
  disabled,
  isUploading,
  onUpload,
  onChange,
  error,
  validationError,
  onErrorChange,
}: ListingPhotosProps) {
  const input = useRef<HTMLInputElement>(null)
  const photoLabels = useRef<(HTMLElement | null)[]>([])
  const pendingFocus = useRef<number | 'upload' | null>(null)
  const isFull = photos.length >= maxPhotos
  const isLocked = disabled || isUploading

  useLayoutEffect(() => {
    const target = pendingFocus.current

    if (target === null) {
      return
    }

    pendingFocus.current = null
    const element =
      target === 'upload' ? input.current : photoLabels.current[target]

    element?.focus()
  }, [photos])

  function select(file?: File) {
    if (!file || isFull || isLocked) {
      return
    }

    if (
      !formats.includes(file.type) ||
      !file.size ||
      file.size > maxFileBytes
    ) {
      onErrorChange(`Выберите непустой ${fileRequirements}`)

      return
    }

    onErrorChange(undefined)
    onUpload(file)
  }

  return (
    <FieldGroup legend="Фотографии" disabled={isLocked}>
      <Field
        label="Добавить фото"
        error={error || validationError}
        hint={
          isFull
            ? `Уже ${maxPhotos} фото. Удалите одно, чтобы добавить другое`
            : `От ${minPhotos} до ${maxPhotos} фото. ${fileRequirements} и ${maxMegapixels} млн пикселей, без анимации`
        }
      >
        {(control) => (
          <div className={styles.upload}>
            <span aria-hidden="true">
              {isUploading ? 'Загружаем фото' : 'Выбрать файл'}
            </span>
            <input
              {...control}
              type="file"
              ref={input}
              accept={formats.join(',')}
              disabled={isFull}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                select(file)
              }}
            />
          </div>
        )}
      </Field>
      {error && (
        <Button
          variant="secondary"
          onClick={() => {
            onErrorChange(undefined)
            input.current?.focus()
          }}
        >
          Пропустить файл
        </Button>
      )}
      <div role="status">
        {isUploading ? 'Загружаем фото' : 'Фото в заявке · ' + photos.length}
      </div>
      {photos.map((photo, index) => {
        const issue = photoIssue(photo, nowMs, attachedPhotoIds)
        const name = 'фото ' + (index + 1)

        return (
          <div key={photo.id} className={styles.row}>
            <LotPhoto
              className={styles.image}
              src={photo.src}
              alt={'Фото ' + (index + 1)}
            />
            <div className={styles.controls}>
              <strong
                tabIndex={-1}
                ref={(element) => {
                  photoLabels.current[index] = element
                }}
              >
                {index === 0 ? 'Обложка' : 'Фото ' + (index + 1)}
              </strong>
              {index > 0 && (
                <Button
                  variant="secondary"
                  aria-label={'Переместить ' + name + ' выше'}
                  onClick={() => {
                    const next = [...photos]
                    next.splice(index, 1)
                    next.splice(index - 1, 0, photo)
                    pendingFocus.current = index - 1
                    onChange(next)
                  }}
                >
                  Выше
                </Button>
              )}
              <Button
                variant="secondary"
                aria-label={'Удалить ' + name}
                onClick={() => {
                  pendingFocus.current = 'upload'
                  onChange(photos.filter(({ id }) => id !== photo.id))
                }}
              >
                Удалить
              </Button>
            </div>
            {issue && (
              <Alert
                tone={photo.status === 'processing' ? 'neutral' : 'danger'}
              >
                {issue}
              </Alert>
            )}
          </div>
        )
      })}
    </FieldGroup>
  )
}
