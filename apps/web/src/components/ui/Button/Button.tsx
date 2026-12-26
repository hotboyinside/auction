import type { ComponentProps } from 'react'
import { LoaderIcon } from '../Loader'
import styles from './Button.module.scss'

type ButtonProps = ComponentProps<'button'> & {
  variant?: 'primary' | 'secondary'
  isLoading?: boolean
  loadingLabel?: string
}

export function Button({
  children,
  variant = 'primary',
  type = 'button',
  disabled,
  isLoading = false,
  loadingLabel = 'Отправляем',
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      className={[styles.button, className].join(' ')}
      data-variant={variant}
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading}
    >
      <span aria-hidden={isLoading}>{children}</span>
      <span className={styles.loading} aria-hidden={!isLoading}>
        {loadingLabel}
        <LoaderIcon />
      </span>
    </button>
  )
}
