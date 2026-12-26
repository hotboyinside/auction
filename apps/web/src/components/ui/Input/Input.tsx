'use client'

import type { ComponentProps } from 'react'
import { Field, type FieldProps } from '../Field'

type InputProps = FieldProps &
  Omit<ComponentProps<'input'>, 'type'> & {
    type?: 'email' | 'tel' | 'text' | 'url' | 'number' | 'search' | 'password'
  }

export function Input({
  id,
  label,
  hint,
  error,
  'aria-describedby': details,
  'aria-invalid': isInvalid,
  ...props
}: InputProps) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      aria-describedby={details}
      aria-invalid={isInvalid}
    >
      {(control) => <input {...props} {...control} />}
    </Field>
  )
}
