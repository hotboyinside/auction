'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { DateTime } from '../../ui/DateTime'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import { Select } from '../../ui/Select'
import { Textarea } from '../../ui/Textarea'
import { EditorAction, WriteFeedback } from '../EditorAction'
import type {
  EditorOrder,
  Claim,
  ClaimDecisionInput,
  EditorTicket,
  SupportReply,
  WriteState,
} from '../utils/types'
import { replySchema } from '../utils/validation'
import styles from '../utils/editor.module.scss'

type ClaimProps = WriteState & {
  kind: 'claim'
  claim: Claim
  editor: EditorOrder
  hasReturnProof?: boolean
  onOpenAttachment: (claimId: string, attachmentId: string) => void
  onDecision: (
    claimId: string,
    input: ClaimDecisionInput,
    version: number,
  ) => void
}
type TicketProps = WriteState &
  EditorTicket & {
    kind: 'ticket'
    onReply: (ticketId: string, input: SupportReply) => void
  }
export type CaseReviewProps = { timeZone: string } & (ClaimProps | TicketProps)

const statuses = {
  open: 'Открыто',
  waiting: 'Ждём ответ',
  resolved: 'Закрыто',
  awaiting_evidence: 'Ждём материалы',
  awaiting_return: 'Ждём возврат вещи',
  resolved_refund: 'Возврат одобрен',
  resolved_no_refund: 'Возврат отклонён',
}

const refunds = {
  none: 'Возврат ещё не создан',
  requested: 'Возврат запрошен',
  processing: 'Провайдер обрабатывает возврат',
  reconciling: 'Проверяем возврат',
  succeeded: 'Деньги возвращены',
  failed: 'Возврат не выполнен',
}

const choices = {
  request_evidence: 'Запросить материалы',
  require_return: 'Запросить возврат вещи',
  approve_refund: 'Одобрить полный возврат',
  reject: 'Отклонить претензию',
}

function Reply({ ticket, isPending, onReply }: TicketProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SupportReply>({
    resolver: zodResolver(replySchema),
    defaultValues: { status: 'waiting', message: '' },
  })

  return (
    <form
      className={styles.stack}
      noValidate
      onSubmit={handleSubmit((input) => {
        if (!isPending) {
          onReply(ticket.id, { message: input.message, status: input.status })
        }
      })}
    >
      <Textarea
        label="Ответ"
        disabled={isPending}
        error={errors.message?.message}
        {...register('message')}
      />
      <Select
        label="После отправки"
        disabled={isPending}
        {...register('status')}
      >
        <option value="waiting">Ждать ответ</option>
        <option value="resolved">Закрыть обращение</option>
      </Select>
      <Button type="submit" isLoading={isPending}>
        Отправить ответ
      </Button>
    </form>
  )
}

function Evidence({
  claim,
  timeZone,
  onOpenAttachment,
  onReloadConflict,
}: ClaimProps & { timeZone: string }) {
  if (!claim.evidence.length) {
    return null
  }

  return (
    <div className={styles.stack}>
      <h3>Материалы претензии</h3>
      {claim.evidence.map((entry) => (
        <div className={styles.sheet} key={entry.id}>
          <div className={styles.header}>
            <strong>
              {entry.actorRole === 'buyer' ? 'Покупатель' : 'Продавец'}
            </strong>
            <small>
              <DateTime timeZone={timeZone} value={entry.createdAt} />
            </small>
          </div>
          <p>{entry.message}</p>
          {entry.attachmentIds.length > 0 && (
            <div className={styles.actions}>
              {entry.attachmentIds.map((id, index) => (
                <Button
                  key={id}
                  variant="secondary"
                  disabled={!!onReloadConflict}
                  onClick={() => onOpenAttachment(claim.id, id)}
                >
                  Вложение {index + 1}
                </Button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function Decision({
  editor,
  claim,
  hasReturnProof,
  onDecision,
  isPending,
}: ClaimProps) {
  const { order } = editor
  const isOpen =
    order.openClaimId === claim.id &&
    claim.status !== 'resolved_no_refund' &&
    claim.status !== 'resolved_refund'

  const isReturnRequired = claim.status === 'awaiting_return' && !hasReturnProof
  const canRefund =
    !isReturnRequired &&
    order.paymentStatus === 'paid' &&
    order.payoutStatus === 'blocked' &&
    order.refundStatus === 'none'

  function action(value: ClaimDecisionInput['action']) {
    return (
      <EditorAction
        label={choices[value]}
        isPrimary={value === 'approve_refund'}
        isDisabled={value === 'approve_refund' && !canRefund}
        isPending={isPending}
        onConfirm={(reason) =>
          onDecision(claim.id, { action: value, reason }, claim.version)
        }
      >
        <strong>Претензия · {claim.id}</strong>
        <p>{claim.message}</p>
        {value === 'approve_refund' && (
          <Alert tone="warning">
            Вся сумма заказа с доставкой ·{' '}
            <Money amountMinor={order.totalMinor} />
          </Alert>
        )}
      </EditorAction>
    )
  }

  return (
    <>
      <div className={styles.sheet}>
        <dl className={styles.facts}>
          <div>
            <dt>Лот</dt>
            <dd>
              <Money amountMinor={order.lotPriceMinor} />
            </dd>
          </div>
          <div>
            <dt>Доставка</dt>
            <dd>
              <Money amountMinor={order.deliveryMinor} />
            </dd>
          </div>
          <div>
            <dt>Полный возврат</dt>
            <dd>
              <Money amountMinor={order.totalMinor} />
            </dd>
          </div>
        </dl>
      </div>
      {(claim.status === 'resolved_refund' ||
        order.refundStatus !== 'none') && (
        <Alert
          tone={order.refundStatus === 'succeeded' ? 'success' : 'neutral'}
        >
          {refunds[order.refundStatus]}
        </Alert>
      )}
      {isOpen && (
        <>
          {!canRefund && (
            <Alert tone="warning">
              {isReturnRequired
                ? 'Сначала подтвердите обратную передачу вещи'
                : 'Сначала проверьте оплату, блокировку выплаты и статус возврата'}
            </Alert>
          )}
          <div className={styles.actions}>
            {claim.status === 'open' && action('request_evidence')}
            {claim.status !== 'awaiting_return' && action('require_return')}
            {action('reject')}
          </div>
          {action('approve_refund')}
        </>
      )}
    </>
  )
}

export function CaseReview(props: CaseReviewProps) {
  const { timeZone, isPending, error, onReloadConflict } = props
  const record = props.kind === 'claim' ? props.claim : props.ticket

  if (props.kind === 'claim' && props.editor.order.id !== props.claim.orderId) {
    return <Alert tone="danger">Претензия относится к другому заказу</Alert>
  }

  return (
    <Panel className={styles.card}>
      <div className={styles.header}>
        <Badge>{statuses[record.status]}</Badge>
        <small>
          <DateTime timeZone={timeZone} value={record.createdAt} />
        </small>
      </div>
      <h2>
        {props.kind === 'claim' ? 'Претензия по заказу' : props.ticket.subject}
      </h2>
      <small>Обращение · {record.id}</small>
      {props.kind === 'claim' ? (
        <>
          <strong>{props.claim.message}</strong>
          {props.claim.resolution && <p>{props.claim.resolution}</p>}
          <Evidence {...props} />
          {!onReloadConflict && (
            <Decision
              key={
                record.id +
                '-' +
                props.claim.version +
                '-' +
                props.editor.order.version
              }
              {...props}
            />
          )}
        </>
      ) : (
        <>
          <div className={styles.sheet}>
            <small>
              {props.orderId
                ? 'Заказ · ' + props.orderId
                : 'Лот · ' + props.lotId}
            </small>
            <strong>{props.initialMessage}</strong>
            <p>{props.contactEmail}</p>
          </div>
          {props.ticket.reply && (
            <Alert title="Отправленный ответ">{props.ticket.reply}</Alert>
          )}
          {props.ticket.status !== 'resolved' && !onReloadConflict && (
            <Reply key={record.id + '-' + record.status} {...props} />
          )}
        </>
      )}
      <WriteFeedback
        isPending={isPending}
        error={error}
        onReloadConflict={onReloadConflict}
      />
    </Panel>
  )
}
