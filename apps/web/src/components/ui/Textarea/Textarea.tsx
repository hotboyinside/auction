'use client'

import type { ComponentProps } from 'react'
import { Field, type FieldProps } from '../Field'

type TextareaProps = FieldProps & ComponentProps<'textarea'>

export function Textarea({
  id,
  label,
  hint,
  error,
  'aria-describedby': details,
  'aria-invalid': isInvalid,
  rows = 4,
  ...props
}: TextareaProps) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      aria-describedby={details}
      aria-invalid={isInvalid}
    >
      {(control) => <textarea rows={rows} {...props} {...control} />}
    </Field>
  )
}
