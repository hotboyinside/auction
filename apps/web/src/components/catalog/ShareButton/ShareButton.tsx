'use client'
import { Share2Icon } from '../../icons/Share2Icon'
import { Button } from '../../ui/Button'
import styles from './ShareButton.module.scss'

export type ShareButtonProps = {
  publicUrl: string
  onShare: (publicUrl: string) => void
  isPending?: boolean
}

export function ShareButton({
  publicUrl,
  onShare,
  isPending,
}: ShareButtonProps) {
  return (
    <Button
      variant="secondary"
      onClick={() => onShare(publicUrl)}
      isLoading={isPending}
      loadingLabel="Готовим ссылку"
    >
      <span className={styles.label}>
        <Share2Icon size={20} />
        Поделиться
      </span>
    </Button>
  )
}
