'use client'

import { emailField } from '@auction/api-client/validation'
import { useId, useState, useRef, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { FormDescription } from '../../ui/Field'
import { Input } from '../../ui/Input'
import { Panel } from '../../ui/Panel'
import type { ReminderInput, ReminderRequest } from '../utils/types'
import { emailSchema, type EmailValues } from '../../../schemas/email.schema'
import styles from './Reminder.module.scss'

export type ReminderProps = {
  target: Pick<ReminderInput, 'targetType' | 'targetId'>
  subscription:
    Pick<ReminderRequest, 'id' | 'status'> | 'unsubscribed' | 'sent' | null
  isGuest?: boolean
  isPending?: boolean
  error?: string
  onSubscribe: (input: ReminderInput) => void
  onUnsubscribe?: (id: string) => void
}

export function Reminder({
  target,
  subscription,
  isGuest = true,
  isPending = false,
  error,
  onSubscribe,
  onUnsubscribe,
}: ReminderProps) {
  const subject =
    target.targetType === 'lot'
      ? 'о начале торгов по лоту'
      : 'о начале аукциона'

  const isSent = subscription === 'sent'
  const isUnsubscribed = subscription === 'unsubscribed'
  const request = typeof subscription === 'object' ? subscription : null

  const status = useRef<HTMLDivElement>(null)
  const isCancelling = useRef(false)

  useEffect(() => {
    if (isCancelling.current && isUnsubscribed) {
      status.current?.focus()
      isCancelling.current = false
    }
  }, [isUnsubscribed])

  return (
    <Panel>
      <h2 className={styles.title}>Напоминание {subject}</h2>
      <div ref={status} role="status" tabIndex={-1}>
        {request?.status === 'awaiting_email_confirmation' && (
          <>
            <strong>Подтвердите email</strong>
            <br />
            Перейдите по ссылке из письма, чтобы включить напоминание.
          </>
        )}
        {request?.status === 'subscribed' && (
          <>Напоминание включено. Пришлём письмо {subject}.</>
        )}
        {isUnsubscribed && <>Напоминание отключено. Письмо не придёт.</>}
        {isSent && <>Письмо уже отправлено. Отменить отправку нельзя.</>}
        {!subscription && (
          <>
            Пришлём одно письмо со ссылкой на{' '}
            {target.targetType === 'lot' ? 'лот' : 'аукцион'}.
          </>
        )}
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {!request &&
        !isSent &&
        (isGuest ? (
          <GuestSubscribeForm
            key={target.targetType + ':' + target.targetId}
            target={target}
            isPending={isPending}
            onSubscribe={onSubscribe}
          />
        ) : (
          <Button
            variant="secondary"
            isLoading={isPending}
            onClick={() => onSubscribe(target)}
          >
            Напомнить по email
          </Button>
        ))}
      {request && onUnsubscribe && (
        <Unsubscribe
          key={target.targetType + ':' + target.targetId + ':' + request.id}
          subject={subject}
          isPending={isPending}
          onConfirm={() => {
            isCancelling.current = true
            onUnsubscribe(request.id)
          }}
        />
      )}
    </Panel>
  )
}

function GuestSubscribeForm({
  target,
  isPending,
  onSubscribe,
}: Pick<ReminderProps, 'target' | 'isPending' | 'onSubscribe'>) {
  const descriptionId = useId()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<EmailValues>({ resolver: zodResolver(emailSchema) })

  function submit({ email }: EmailValues) {
    if (!isPending) {
      onSubscribe({ ...target, email })
    }
  }

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit(submit)}>
      <FormDescription id={descriptionId}>
        Сначала пришлём ссылку для подтверждения. Аккаунт не создаётся
      </FormDescription>
      <Input
        {...register('email')}
        label="Email"
        type="email"
        autoComplete="email"
        maxLength={emailField.maxLength}
        required
        disabled={isPending}
        aria-describedby={descriptionId}
        error={errors.email?.message}
      />
      <Button type="submit" variant="secondary" isLoading={isPending}>
        Напомнить по email
      </Button>
    </form>
  )
}

function Unsubscribe({
  subject,
  isPending,
  onConfirm,
}: {
  subject: string
  isPending: boolean
  onConfirm: () => void
}) {
  const [isConfirming, setIsConfirming] = useState(false)

  return (
    <>
      <Button
        variant="secondary"
        isLoading={isPending}
        loadingLabel="Отключаем"
        onClick={() => setIsConfirming(true)}
      >
        Отключить напоминание
      </Button>
      <Dialog
        title="Отключить напоминание?"
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
      >
        Письмо {subject} не придёт.
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => setIsConfirming(false)}>
            Оставить
          </Button>
          <Button
            disabled={isPending}
            onClick={() => {
              setIsConfirming(false)
              onConfirm()
            }}
          >
            Отключить
          </Button>
        </div>
      </Dialog>
    </>
  )
}
