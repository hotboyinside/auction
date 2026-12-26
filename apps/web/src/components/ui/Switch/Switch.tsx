import type { ReactNode } from 'react'
import styles from './Switch.module.scss'

type SwitchProps = {
  children: ReactNode
  isPressed: boolean
  onPressedChange: (isPressed: boolean) => void
  disabled?: boolean
  'aria-describedby'?: string
}

export function Switch({
  children,
  isPressed,
  onPressedChange,
  ...props
}: SwitchProps) {
  return (
    <button
      {...props}
      type="button"
      className={styles.toggle}
      aria-pressed={isPressed}
      onClick={() => onPressedChange(!isPressed)}
    >
      {children}
      <span className={styles.track} aria-hidden="true" />
    </button>
  )
}
