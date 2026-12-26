import type { ComponentProps } from 'react'
import styles from './Panel.module.scss'

export function Panel({ className = '', ...props }: ComponentProps<'div'>) {
  return <div {...props} className={[styles.panel, className].join(' ')} />
}
