'use client'

import { emailField } from '@auction/api-client/validation'
import { zodResolver } from '@hookform/resolvers/zod'
import { useId } from 'react'
import { useForm } from 'react-hook-form'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { FormDescription } from '../../ui/Field'
import { Input } from '../../ui/Input'
import type { EmailChallengeCreate } from '../utils/types'
import { secondsUntil } from '../utils/secondsUntil'
import { emailSchema, type EmailValues } from '../../../schemas/email.schema'
import styles from './EmailForm.module.scss'

export type EmailFormProps = {
  initialEmail?: string
  nowMs: number
  sendRetryAtMs?: number
  isPending?: boolean
  error?: string
  onRequestCode: (input: EmailChallengeCreate) => void
}

export function EmailForm({
  initialEmail = '',
  nowMs,
  sendRetryAtMs = 0,
  isPending = false,
  error,
  onRequestCode,
}: EmailFormProps) {
  const descriptionId = useId()
  const seconds = secondsUntil(nowMs, sendRetryAtMs)
  const canSend = !isPending && seconds === 0
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<EmailValues>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: initialEmail },
  })

  function submit({ email }: EmailValues) {
    if (canSend) {
      onRequestCode({ email })
    }
  }

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit(submit)}>
      <FormDescription id={descriptionId}>
        Отправим на вашу почту одноразовый код для входа
      </FormDescription>
      <Input
        {...register('email')}
        type="email"
        autoComplete="email"
        label="Электронная почта"
        aria-describedby={descriptionId}
        placeholder="name@example.com"
        disabled={isPending}
        maxLength={emailField.maxLength}
        error={errors.email?.message}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" isLoading={isPending} disabled={!canSend}>
        {seconds > 0 ? 'Получить код через ' + seconds + ' с' : 'Получить код'}
      </Button>
    </form>
  )
}
