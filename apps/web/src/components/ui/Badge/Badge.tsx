import type { ReactNode } from 'react'
import styles from './Badge.module.scss'

type BadgeProps = {
  children: ReactNode
  tone?: 'neutral' | 'warning' | 'success' | 'danger'
}

export function Badge({ children, tone = 'neutral' }: BadgeProps) {
  return (
    <span data-tone={tone} className={styles.badge}>
      {children}
    </span>
  )
}
