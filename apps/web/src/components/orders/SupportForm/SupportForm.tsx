'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { emailSchema } from '../../../schemas/email.schema'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Input } from '../../ui/Input'
import { Panel } from '../../ui/Panel'
import { Textarea } from '../../ui/Textarea'
import { messageSchema, messageLimitText } from '../utils/message'
import type { SupportInput, SupportTicket } from '../utils/types'
import styles from './SupportForm.module.scss'

const schema = z.discriminatedUnion('target', [
  emailSchema.extend({ target: z.literal('lot'), message: messageSchema }),
  z.object({ target: z.literal('order'), message: messageSchema }),
])

type Values = z.infer<typeof schema>
type Target = { lotId: string } | { orderId: string }
export type SupportFormProps = {
  target: Target
  isPending?: boolean
  error?: string
  ticket?: SupportTicket
  onSubmit: (input: SupportInput) => void
}

const statuses = {
  open: 'Открыто',
  waiting: 'В ожидании',
  resolved: 'Решено',
}

function Message({ target, isPending, error, onSubmit }: SupportFormProps) {
  const isGuest = 'lotId' in target
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { target: isGuest ? 'lot' : 'order', message: '' },
  })

  function submit(values: Values) {
    if (isPending) {
      return
    }

    if ('lotId' in target && values.target === 'lot') {
      onSubmit({
        lotId: target.lotId,
        email: values.email,
        message: values.message,
      })
    } else if ('orderId' in target && values.target === 'order') {
      onSubmit({ orderId: target.orderId, message: values.message })
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(submit)}>
      {isGuest && (
        <Input
          {...register('email')}
          type="email"
          autoComplete="email"
          label="Электронная почта"
          error={'email' in errors ? errors.email?.message : undefined}
          disabled={isPending}
        />
      )}
      <Textarea
        {...register('message')}
        label={isGuest ? 'Вопрос о лоте' : 'Вопрос о заказе'}
        hint={`До ${messageLimitText}`}
        error={errors.message?.message}
        disabled={isPending}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" isLoading={isPending}>
        {error ? 'Повторить отправку' : 'Отправить обращение'}
      </Button>
    </form>
  )
}

export function SupportForm(props: SupportFormProps) {
  const { target, ticket } = props
  const isGuest = 'lotId' in target

  return (
    <Panel className={styles.help}>
      <h2>Нужна помощь</h2>
      <p>
        {isGuest
          ? 'Статус обращения и ответ придут по email'
          : 'Ответ придёт по email из вашего профиля'}
      </p>
      {ticket ? (
        <Alert tone="success" title="Обращение создано">
          {!isGuest && (
            <>
              Статус · {statuses[ticket.status]}
              {ticket.reply && <p>{ticket.reply}</p>}
            </>
          )}
        </Alert>
      ) : (
        <Message
          key={isGuest ? 'lot-' + target.lotId : 'order-' + target.orderId}
          {...props}
        />
      )}
    </Panel>
  )
}
