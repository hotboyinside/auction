'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Input } from '../../ui/Input'
import type { FulfillmentContact } from '../utils/types'
import { contactSchema, type ContactValues } from './ContactForm.schema'
import styles from './OrderSummary.module.scss'

export function ContactForm({
  contact,
  isPending,
  error,
  onSave,
  onCancel,
}: {
  contact: FulfillmentContact | null
  isPending: boolean
  error?: string
  onSave: (input: FulfillmentContact) => void
  onCancel: () => void
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ContactValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      recipientName: contact?.recipientName ?? '',
      recipientPhone: contact?.recipientPhone ?? '',
    },
  })

  function submit({ recipientName, recipientPhone }: ContactValues) {
    if (!isPending) {
      onSave({
        recipientName: recipientName.trim(),
        recipientPhone: recipientPhone.trim() || null,
      })
    }
  }

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit(submit)}>
      <Input
        {...register('recipientName')}
        autoComplete="shipping name"
        label="Имя получателя"
        disabled={isPending}
        error={errors.recipientName?.message}
      />
      <Input
        {...register('recipientPhone')}
        type="tel"
        autoComplete="shipping tel"
        label="Телефон"
        hint="Необязательно"
        disabled={isPending}
        error={errors.recipientPhone?.message}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" isLoading={isPending} loadingLabel="Сохраняем">
        {error ? 'Повторить сохранение' : 'Сохранить получателя'}
      </Button>
      {contact && (
        <Button variant="secondary" disabled={isPending} onClick={onCancel}>
          Оставить без изменений
        </Button>
      )}
    </form>
  )
}
