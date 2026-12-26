import type { ReactNode } from 'react'
import styles from './Alert.module.scss'

type AlertProps = {
  children: ReactNode
  tone?: 'neutral' | 'warning' | 'danger' | 'success'
  title?: string
}

export function Alert({ tone = 'neutral', title, children }: AlertProps) {
  return (
    <div
      className={styles.alert}
      role={tone === 'danger' ? 'alert' : 'status'}
      data-tone={tone}
    >
      {title && <strong>{title}</strong>}
      {children}
    </div>
  )
}
