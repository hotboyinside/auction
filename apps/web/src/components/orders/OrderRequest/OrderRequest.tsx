'use client'

import { orderLimits } from '@auction/api-client/limits'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { Panel } from '../../ui/Panel'
import { Select } from '../../ui/Select'
import { Textarea } from '../../ui/Textarea'
import {
  messageSchema,
  messageLimitText,
  cancellationLimitText,
} from '../utils/message'
import type {
  ClaimInput,
  ClaimEvidenceInput,
  CancellationInput,
  UploadStatus,
} from '../utils/types'
import styles from './OrderRequest.module.scss'

const reasons = {
  damaged: 'Товар повреждён',
  not_as_described: 'Не соответствует описанию',
  not_received: 'Товар не получен',
  other: 'Другая причина',
} satisfies Record<ClaimInput['reason'], string>

const { maxAttachments } = orderLimits
const schema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('cancellation'),
    message: z
      .string()
      .trim()
      .min(1, 'Укажите причину отмены')
      .refine(
        (value) =>
          Array.from(value).length <= orderLimits.maxCancellationReasonLength,
        `Сократите причину до ${cancellationLimitText}`,
      ),
  }),
  z.object({
    kind: z.literal('claim'),
    message: messageSchema,
    reason: z.enum(['damaged', 'not_as_described', 'not_received', 'other'], {
      error: 'Выберите причину',
    }),
  }),
  z.object({ kind: z.literal('evidence'), message: messageSchema }),
])

type Values = z.infer<typeof schema>
type Attachments = {
  nowMs: number
  isUploading?: boolean
  files: (UploadStatus & { name: string })[]
  onUpload: (files: File[]) => void
  onRemove: (id: string) => void
}
export type OrderRequestProps = {
  orderId: string
  isPending?: boolean
  error?: string
} & (
  | { kind: 'cancellation'; onSubmit: (input: CancellationInput) => void }
  | ({ kind: 'claim'; onSubmit: (input: ClaimInput) => void } & Attachments)
  | ({
      kind: 'evidence'
      claimId: string
      onSubmit: (input: ClaimEvidenceInput) => void
    } & Attachments)
)
const titles = {
  claim: 'Сообщить о проблеме',
  cancellation: 'Запросить отмену',
  evidence: 'Дополнить претензию',
}

const submitLabels = {
  claim: 'Отправить претензию',
  cancellation: 'Отправить запрос',
  evidence: 'Отправить материалы',
}

function RequestForm(props: OrderRequestProps) {
  const { kind, isPending, error } = props
  const [fileError, setFileError] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { kind, message: '' },
  })

  const attachments = props.kind === 'cancellation' ? null : props
  const files =
    attachments?.files.map((file) => {
      const statuses = {
        ready: 'Готово',
        processing: 'Проверяем файл',
        rejected: 'Файл отклонён',
      }

      const isExpired = Date.parse(file.expiresAt) <= attachments.nowMs

      return {
        ...file,
        label: isExpired ? 'Срок загрузки истёк' : statuses[file.status],
        isReady: !isExpired && file.status === 'ready',
      }
    }) ?? []

  const canSubmit =
    !fileError &&
    !attachments?.isUploading &&
    !isPending &&
    files.length <= maxAttachments &&
    files.every((file) => file.isReady)

  function submit(values: Values) {
    if (!canSubmit) {
      return
    }

    const { message } = values
    const attachmentIds = files.map((file) => file.id)

    if (props.kind === 'cancellation') {
      props.onSubmit({ reason: message })
    } else if (props.kind === 'claim' && values.kind === 'claim') {
      props.onSubmit({ reason: values.reason, message, attachmentIds })
    } else if (props.kind === 'evidence') {
      props.onSubmit({ message, attachmentIds })
    }
  }

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit(submit)}>
      <h2>{titles[kind]}</h2>
      {kind === 'cancellation' && (
        <p>
          Поддержка проверит, передана ли посылка перевозчику. Сам запрос не
          отменяет заказ
        </p>
      )}
      {kind === 'claim' && (
        <Select
          label="Причина"
          {...register('reason')}
          disabled={isPending}
          error={'reason' in errors ? errors.reason?.message : undefined}
        >
          <option value="">Выберите причину</option>
          {Object.entries(reasons).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
      )}
      <Textarea
        {...register('message')}
        label={kind === 'cancellation' ? 'Причина отмены' : 'Сообщение'}
        hint={
          kind === 'cancellation'
            ? `До ${cancellationLimitText}`
            : `До ${messageLimitText}`
        }
        disabled={isPending}
        error={errors.message?.message}
      />
      {attachments && (
        <>
          <Field
            label="Вложения"
            hint={`До ${maxAttachments} файлов, необязательно`}
            error={fileError}
          >
            {(control) => (
              <div className={styles.upload}>
                <span aria-hidden="true">
                  {attachments.isUploading
                    ? 'Загружаем файлы'
                    : 'Выбрать файлы'}
                </span>
                <input
                  {...control}
                  type="file"
                  multiple
                  disabled={
                    isPending ||
                    attachments.isUploading ||
                    files.length >= maxAttachments
                  }
                  onChange={(event) => {
                    const selected = Array.from(event.currentTarget.files ?? [])
                    event.currentTarget.value = ''

                    if (selected.length + files.length > maxAttachments) {
                      setFileError(
                        `Можно добавить не более ${maxAttachments} файлов`,
                      )

                      return
                    }

                    setFileError('')

                    if (selected.length) {
                      attachments.onUpload(selected)
                    }
                  }}
                />
              </div>
            )}
          </Field>
          {fileError && (
            <Button
              variant="secondary"
              disabled={isPending}
              onClick={() => setFileError('')}
            >
              Пропустить выбранные файлы
            </Button>
          )}
          {files.map((file) => (
            <div key={file.id} className={styles.file}>
              <span role="status">
                {file.name} · {file.label}
              </span>
              <Button
                variant="secondary"
                disabled={isPending}
                aria-label={'Удалить ' + file.name}
                onClick={() => {
                  setFileError('')
                  attachments.onRemove(file.id)
                }}
              >
                Удалить
              </Button>
            </div>
          ))}
        </>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" isLoading={isPending} disabled={!canSubmit}>
        {error ? 'Повторить отправку' : submitLabels[kind]}
      </Button>
    </form>
  )
}

export function OrderRequest(props: OrderRequestProps) {
  const target = props.kind === 'evidence' ? props.claimId : ''
  const formKey = [props.kind, props.orderId, target].join(':')

  return (
    <Panel>
      <RequestForm key={formKey} {...props} />
    </Panel>
  )
}
