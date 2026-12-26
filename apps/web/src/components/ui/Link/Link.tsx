import type { ComponentProps } from 'react'
import styles from './Link.module.scss'

type LinkProps = ComponentProps<'a'> & { href: string }

export function Link({ className = '', ...props }: LinkProps) {
  return <a {...props} className={[styles.link, className].join(' ')} />
}
