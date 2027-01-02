'use client'

import { useState } from 'react'
import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { DateTime } from '../../ui/DateTime'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import { Select } from '../../ui/Select'
import { EditorAction, WriteFeedback } from '../EditorAction'
import type {
  EditorOrder,
  MoneyOperation,
  Reconciliation,
  ReconciliationInput,
  WriteState,
} from '../utils/types'
import { operationStatuses } from '../utils/operations'
import styles from '../utils/editor.module.scss'

export type ReconciliationPanelProps = WriteState & {
  editor: EditorOrder
  operations: MoneyOperation[]
  requests: Reconciliation[]
  timeZone: string
  onRequest: (orderId: string, input: ReconciliationInput) => void
}

const kinds = { payment: 'Оплата', refund: 'Возврат', payout: 'Выплата' }
const states = {
  queued: 'Заявка на сверку в очереди',
  checking: 'Сверяем с провайдером',
  resolved: 'Сверка завершена',
  needs_review: 'Нужен ручной разбор',
}

const payments = {
  unpaid: 'Не оплачен',
  in_progress: 'Оплата в процессе',
  reconciling: 'Проверяем оплату',
  paid: 'Заказ оплачен',
}

export function ReconciliationPanel(props: ReconciliationPanelProps) {
  return <Operations key={props.editor.order.id} {...props} />
}

function Operations({
  editor,
  operations,
  requests,
  timeZone,
  onRequest,
  isPending,
  error,
  onReloadConflict,
}: ReconciliationPanelProps) {
  const { order, actions } = editor
  const [selectedId, setSelectedId] = useState(editor.activeMoneyOperationId)
  const matching = operations.filter(
    (operation) => operation.orderId === order.id,
  )

  const selected = matching.find((operation) => operation.id === selectedId)
  const history = requests.filter(
    (entry) =>
      entry.orderId === order.id &&
      entry.operationId === selected?.id &&
      entry.operation === selected?.kind,
  )

  const isReconciling = history.some(
    (entry) => entry.status === 'queued' || entry.status === 'checking',
  )

  const canRequest = actions.includes('request_reconciliation')

  return (
    <Panel className={styles.card}>
      <div className={styles.header}>
        <small>Заказ · {order.id}</small>
        <Badge>{payments[order.paymentStatus]}</Badge>
      </div>
      <h2>Сверка операций</h2>
      {!matching.length ? (
        <Alert>В заказе пока нет денежных операций</Alert>
      ) : (
        <Select
          label="Операция"
          disabled={isPending || !!onReloadConflict}
          value={selected?.id ?? ''}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          <option value="">Выберите операцию</option>
          {matching.map((operation, index) => (
            <option value={operation.id} key={operation.id}>
              № {index + 1} · {kinds[operation.kind]} ·{' '}
              {operationStatuses[operation.status]}
            </option>
          ))}
        </Select>
      )}
      {selected && (
        <>
          <div className={styles.sheet}>
            <div className={styles.header}>
              <h3>
                {kinds[selected.kind]} ·{' '}
                <Money amountMinor={selected.amountMinor} />
              </h3>
              <Badge>{operationStatuses[selected.status]}</Badge>
            </div>
            <p>{selected.id}</p>
            <small>
              Обновлено ·{' '}
              <DateTime timeZone={timeZone} value={selected.updatedAt} />
            </small>
          </div>
          {history.length > 0 && (
            <div className={styles.stack}>
              <h3>Запросы на сверку</h3>
              {history.map((request) => (
                <div className={styles.row} key={request.id}>
                  <Badge
                    tone={
                      request.status === 'needs_review' ? 'warning' : 'neutral'
                    }
                  >
                    {states[request.status]}
                  </Badge>
                  <small>Запрос · {request.id}</small>
                </div>
              ))}
              {isReconciling && (
                <Alert>Запрос принят. Итог операции подтвердит провайдер</Alert>
              )}
            </div>
          )}
          {!canRequest && <p>Запрос сверки недоступен для этого заказа</p>}
          {!onReloadConflict && canRequest && !isReconciling && (
            <EditorAction
              key={selected.id + '-' + selected.version}
              label="Запросить сверку"
              isPrimary
              isPending={isPending}
              onConfirm={(reason) =>
                onRequest(order.id, { operationId: selected.id, reason })
              }
            >
              <strong>
                {kinds[selected.kind]} ·{' '}
                <Money amountMinor={selected.amountMinor} />
              </strong>
              <p>Операция · {selected.id}</p>
              <p>
                Запрос проверит результат у провайдера. Деньги повторно не
                переводятся
              </p>
            </EditorAction>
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
