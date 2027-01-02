'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { Textarea } from '../../ui/Textarea'
import { reasonSchema } from '../utils/validation'
import type { WriteState } from '../utils/types'
import styles from '../utils/editor.module.scss'

export type EditorActionProps = {
  label: string
  children: ReactNode
  isPending?: boolean
  isDisabled?: boolean
  isPrimary?: boolean
  requiresReason?: boolean
  confirmLabel?: string
  onConfirm: (reason: string) => void
}

export function EditorAction(props: EditorActionProps) {
  // Если действие снова станет доступно, требуется новое подтверждение.
  const key = props.isPending || props.isDisabled ? 'blocked' : 'available'

  return <Confirmation key={key} {...props} />
}

function Confirmation({
  label,
  children,
  isPending,
  isDisabled,
  isPrimary,
  requiresReason = true,
  confirmLabel = 'Подтвердить',
  onConfirm,
}: EditorActionProps) {
  const [isOpen, setOpen] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<z.infer<typeof reasonSchema>>({
    resolver: zodResolver(reasonSchema),
  })

  function close() {
    setOpen(false)
    reset()
  }

  function confirm(reason: string) {
    if (isDisabled || isPending) {
      return
    }

    close()
    onConfirm(reason)
  }

  return (
    <>
      <Button
        variant={isPrimary ? 'primary' : 'secondary'}
        disabled={isDisabled || isPending}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      {isOpen && (
        <Dialog title={label} isOpen onClose={close}>
          <div className={styles.stack}>
            {children}
            {requiresReason ? (
              <form
                className={styles.stack}
                noValidate
                onSubmit={handleSubmit(({ reason }) => confirm(reason))}
              >
                <Textarea
                  label="Причина"
                  rows={3}
                  error={errors.reason?.message}
                  {...register('reason')}
                />
                <Button type="submit">{confirmLabel}</Button>
              </form>
            ) : (
              <Button onClick={() => confirm('')}>{confirmLabel}</Button>
            )}
            <Button variant="secondary" onClick={close}>
              Назад
            </Button>
          </div>
        </Dialog>
      )}
    </>
  )
}

export function WriteFeedback({
  isPending,
  error,
  onReloadConflict,
}: WriteState) {
  if (onReloadConflict) {
    return (
      <>
        <Alert tone="warning" title="Данные изменились">
          Обновите данные и заново проверьте решение
        </Alert>
        <Button
          variant="secondary"
          onClick={onReloadConflict}
          isLoading={isPending}
          loadingLabel="Обновляем"
        >
          Обновить данные
        </Button>
      </>
    )
  }

  if (isPending) {
    return <Alert>Сохраняем решение</Alert>
  }

  if (error) {
    return <Alert tone="danger">{error}</Alert>
  }

  return null
}
