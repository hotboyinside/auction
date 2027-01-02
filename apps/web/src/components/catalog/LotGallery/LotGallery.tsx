'use client'
import { useState } from 'react'
import { LotPhoto, type LotPhotoProps } from '../LotPhoto'
import type { Lot } from '../utils/types'
import styles from './LotGallery.module.scss'

export type LotGalleryProps = Pick<Lot, 'photoUrls' | 'title'> &
  Pick<LotPhotoProps, 'onPhotoStatus' | 'loading'>

export function LotGallery({
  title,
  photoUrls,
  onPhotoStatus,
  loading,
}: LotGalleryProps) {
  const [selected, setSelected] = useState<string>()
  const index = selected ? Math.max(0, photoUrls.indexOf(selected)) : 0
  const count = photoUrls.length
  const caption = 'Фото ' + (index + 1) + ' из ' + count

  return (
    <div className={styles.gallery}>
      <div className={styles.main}>
        <LotPhoto
          className={styles.preview}
          loading={loading}
          onPhotoStatus={onPhotoStatus}
          src={photoUrls[index] ?? null}
          alt={title + ' · ' + caption}
        />
        {count > 1 && (
          <span className={styles.counter} role="status">
            {caption}
          </span>
        )}
      </div>
      {count > 1 && (
        <div className={styles.strip} role="group" aria-label="Фотографии лота">
          {photoUrls.map((src, i) => (
            <button
              type="button"
              className={styles.thumb}
              key={src}
              aria-label={'Фото ' + (i + 1)}
              aria-pressed={i === index}
              onClick={() => setSelected(src)}
            >
              <LotPhoto
                src={src}
                alt=""
                onPhotoStatus={onPhotoStatus}
                loading={loading}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
