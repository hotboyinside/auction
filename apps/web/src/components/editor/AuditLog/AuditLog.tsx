import { Badge } from '../../ui/Badge'
import { DateTime } from '../../ui/DateTime'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import type { AuditEvent } from '../utils/types'
import { operationStatuses } from '../utils/operations'
import styles from '../utils/editor.module.scss'

export type AuditLogProps = { events: AuditEvent[]; timeZone: string }

const actions = {
  pause: 'Остановка торгов',
  schedule_resume: 'Расписание',
  resume: 'Продолжение торгов',
  hold_placed: 'Остановка исполнения',
  hold_released: 'Снятие ограничения',
  cancellation_decision: 'Решение об отмене',
  unpaid_cancellation: 'Отмена при неоплате',
  claim_decision: 'Решение по претензии',
  reconciliation_requested: 'Запрос сверки',
  reconciliation_result: 'Результат сверки',
}

const results = {
  paused: 'Пауза',
  active_lot_cancelled: 'Лот отменён',
  schedule_updated: 'Расписание изменено',
  resumed: 'Торги возобновлены',
  completed: 'Торги завершены',
  held: 'Приостановлено',
  released: 'Ограничение снято',
  accepted: 'Одобрено',
  rejected: 'Отклонено',
  checking: 'Идёт проверка',
  cancelled: 'Заказ отменён',
  blocked: 'Отмена заблокирована',
  awaiting_evidence: 'Запрошены материалы',
  awaiting_return: 'Ожидаем возврат вещи',
  resolved_refund: 'Возврат одобрен',
  resolved_no_refund: 'Возврат отклонён',
  queued: 'В очереди',
  needs_review: 'Нужен разбор',
  resolved: 'Сверка завершена',
}

export function AuditLog({ events, timeZone }: AuditLogProps) {
  if (!events.length) {
    return (
      <EmptyState title="В журнале пока нет записей">
        Здесь появятся решения и результаты проверок
      </EmptyState>
    )
  }

  return (
    <Panel className={styles.card}>
      <h2>Журнал решений</h2>
      <ol className={styles.list}>
        {events.map((event) => (
          <li key={event.id} className={styles.row}>
            <div className={styles.header}>
              <h3>{actions[event.action]}</h3>
              <Badge>{results[event.result]}</Badge>
            </div>
            <p>{event.reason}</p>
            {'lotId' in event && event.lotId && (
              <small>Лот · {event.lotId}</small>
            )}
            {'moneyOperationId' in event && event.moneyOperationId && (
              <small>
                Операция · {event.moneyOperationId}{' '}
                {event.moneyOperationStatus &&
                  operationStatuses[event.moneyOperationStatus]}
              </small>
            )}
            <div className={styles.header}>
              <strong>
                {event.actor.kind === 'system'
                  ? 'Система'
                  : event.actor.displayName}
              </strong>
              <small>
                <DateTime timeZone={timeZone} value={event.recordedAt} />
              </small>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
