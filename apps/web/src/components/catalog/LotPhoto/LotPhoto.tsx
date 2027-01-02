'use client'

import Image from 'next/image'
import { useEffect, useState } from 'react'
import { ImageOffIcon } from '../../icons/ImageOffIcon'
import styles from './LotPhoto.module.scss'

export type LotPhotoProps = {
  src: string | null
  alt: string
  className?: string
  loading?: 'lazy' | 'eager'
  onPhotoStatus?: (src: string, status: 'ready' | 'failed') => void
}

export function LotPhoto({ className = '', ...props }: LotPhotoProps) {
  return (
    <span className={[styles.photo, className].join(' ')}>
      <PhotoContent key={props.src} {...props} />
    </span>
  )
}

function PhotoContent({ src, alt, onPhotoStatus, loading }: LotPhotoProps) {
  const [hasFailed, setHasFailed] = useState(false)

  useEffect(() => {
    if (!hasFailed) {
      return
    }

    const retry = () => setHasFailed(false)
    window.addEventListener('online', retry)

    return () => window.removeEventListener('online', retry)
  }, [hasFailed])

  if (!src || hasFailed) {
    return (
      <span className={styles.missing}>
        <ImageOffIcon />
        <span>Нет фото</span>
      </span>
    )
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      unoptimized
      loading={loading}
      onLoad={() => onPhotoStatus?.(src, 'ready')}
      onError={() => {
        setHasFailed(true)
        onPhotoStatus?.(src, 'failed')
      }}
    />
  )
}
