import type { ComponentProps } from 'react'
import styles from './FieldGroup.module.scss'

type FieldGroupProps = ComponentProps<'fieldset'> & { legend: string }

export function FieldGroup({
  legend,
  children,
  className = '',
  ...props
}: FieldGroupProps) {
  return (
    <fieldset {...props} className={[styles.group, className].join(' ')}>
      <legend>{legend}</legend>
      {children}
    </fieldset>
  )
}
