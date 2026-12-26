'use client'

import type { ComponentProps } from 'react'
import { Field, type FieldProps } from '../Field'

type SelectProps = FieldProps & ComponentProps<'select'>

export function Select({
  id,
  label,
  hint,
  error,
  'aria-describedby': details,
  'aria-invalid': isInvalid,
  ...props
}: SelectProps) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      aria-describedby={details}
      aria-invalid={isInvalid}
    >
      {(control) => <select {...props} {...control} />}
    </Field>
  )
}
