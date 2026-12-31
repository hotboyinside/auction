'use client'

import { emailCodeLength } from '@auction/api-client/validation'
import { zodResolver } from '@hookform/resolvers/zod'
import { useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Alert } from '../../ui/Alert'
import { FormDescription } from '../../ui/Field'
import { Input } from '../../ui/Input'
import { Button } from '../../ui/Button'
import type { EmailChallenge, EmailCode } from '../utils/types'
import { secondsUntil } from '../utils/secondsUntil'
import { codeSchema, type CodeValues } from './CodeForm.schema'
import styles from './CodeForm.module.scss'

export type CodeFormProps = {
  challenge: EmailChallenge
  email: string
  nowMs: number
  isVerificationLimited?: boolean
  sendRetryAtMs?: number
  pending?: 'verify' | 'resend'
  error?: 'invalid' | 'expired' | 'unavailable'
  onVerify: (id: string, input: EmailCode) => void
  onResend: () => void
  onEditEmail: () => void
}

export function CodeForm(props: CodeFormProps) {
  // У нового письма другой код, прежнее значение поля не переносим.
  return <ChallengeForm key={props.challenge.id} {...props} />
}

function ChallengeForm({
  challenge,
  email,
  nowMs,
  isVerificationLimited = false,
  sendRetryAtMs = 0,
  pending,
  error,
  onVerify,
  onResend,
  onEditEmail,
}: CodeFormProps) {
  const descriptionId = useId()
  const [hasEditedSinceSubmit, setEditedSinceSubmit] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CodeValues>({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: '' },
  })

  const isExpired =
    error === 'expired' || nowMs >= Date.parse(challenge.expiresAt)

  const isPending = pending !== undefined
  const needsNewCode = isExpired || isVerificationLimited
  const seconds = secondsUntil(
    nowMs,
    Math.max(Date.parse(challenge.resendAfter), sendRetryAtMs),
  )

  const canResend = !isPending && seconds === 0
  let codeError = errors.code?.message

  if (isExpired) {
    codeError = 'Срок действия кода истёк. Запросите новый'
  } else if (isVerificationLimited) {
    codeError = 'Попытки ввода закончились. Запросите новый код'
  } else if (
    error === 'invalid' &&
    !hasEditedSinceSubmit &&
    !isPending &&
    !codeError
  ) {
    codeError = 'Код не подошёл. Проверьте цифры из последнего письма'
  }

  function submit({ code }: CodeValues) {
    if (!isPending && !needsNewCode) {
      setEditedSinceSubmit(false)
      onVerify(challenge.id, { code })
    }
  }

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit(submit)}>
      <FormDescription id={descriptionId}>
        Отправили код на {email}
      </FormDescription>
      <Input
        {...register('code', { onChange: () => setEditedSinceSubmit(true) })}
        className={styles.code}
        autoComplete="one-time-code"
        inputMode="numeric"
        label="Код из письма"
        aria-describedby={descriptionId}
        maxLength={emailCodeLength}
        error={codeError}
        disabled={isPending || needsNewCode}
      />
      {error === 'unavailable' && (
        <Alert tone="danger">Нет связи. Попробуйте ещё раз.</Alert>
      )}
      {!needsNewCode && (
        <Button
          type="submit"
          isLoading={pending === 'verify'}
          loadingLabel="Проверяем"
          disabled={isPending}
        >
          Войти
        </Button>
      )}
      <Button
        variant={needsNewCode ? 'primary' : 'secondary'}
        isLoading={pending === 'resend'}
        disabled={!canResend}
        onClick={() => onResend()}
      >
        {seconds > 0
          ? 'Новый код через ' + seconds + ' с'
          : 'Отправить новый код'}
      </Button>
      <button
        type="button"
        className={styles.change}
        disabled={isPending}
        onClick={() => onEditEmail()}
      >
        Изменить почту
      </button>
    </form>
  )
}
