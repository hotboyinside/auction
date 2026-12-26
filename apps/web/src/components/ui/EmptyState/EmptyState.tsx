import type { ReactNode } from 'react'
import { Panel } from '../Panel'
import styles from './EmptyState.module.scss'

type EmptyStateProps = {
  title: string
  children: ReactNode
  action?: ReactNode
}

export function EmptyState({ title, children, action }: EmptyStateProps) {
  return (
    <Panel>
      <h2 className={styles.heading}>{title}</h2>
      <div className={styles.message}>{children}</div>
      {action}
    </Panel>
  )
}
