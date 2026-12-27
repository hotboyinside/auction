'use client'

import { HeartIcon } from '../../icons/HeartIcon'
import { Button } from '../../ui/Button'
import styles from './FavoriteButton.module.scss'

export type FavoriteButtonProps = {
  title: string
  isFavorite: boolean
  onChange: (isFavorite: boolean) => void
  isPending?: boolean
}

export function FavoriteButton({
  title,
  isFavorite,
  onChange,
  isPending,
}: FavoriteButtonProps) {
  const action = isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'

  return (
    <Button
      className={styles.favorite}
      variant="secondary"
      aria-label={'Избранное · ' + title}
      title={action}
      aria-pressed={isFavorite}
      isLoading={isPending}
      loadingLabel=""
      onClick={() => onChange(!isFavorite)}
    >
      <HeartIcon size={20} fill={isFavorite ? 'currentColor' : 'none'} />
    </Button>
  )
}
