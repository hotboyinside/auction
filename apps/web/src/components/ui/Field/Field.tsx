import { useId, type AriaAttributes, type ReactNode } from 'react'
import styles from './Field.module.scss'

export type FieldProps = {
  id?: string
  label: string
  hint?: string
  error?: string
  'aria-invalid'?: AriaAttributes['aria-invalid']
  'aria-describedby'?: string
}

type ControlProps = {
  id: string
  'aria-describedby'?: string
  'aria-invalid': AriaAttributes['aria-invalid']
}

export function Field({
  id,
  label,
  hint,
  error,
  'aria-describedby': details,
  'aria-invalid': isInvalid = false,
  children,
}: FieldProps & { children: (props: ControlProps) => ReactNode }) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const hintId = controlId + '-hint'
  const errorId = controlId + '-error'
  const describedBy =
    [details, hint && hintId, error && errorId].filter(Boolean).join(' ') ||
    undefined

  return (
    <div className={styles.field}>
      <label htmlFor={controlId}>{label}</label>
      {children({
        id: controlId,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : isInvalid,
      })}
      {hint && <small id={hintId}>{hint}</small>}
      {error && (
        <small id={errorId} role="alert">
          {error}
        </small>
      )}
    </div>
  )
}
