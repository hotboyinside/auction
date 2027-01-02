import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { auction, operation, live } from '../utils/fixtures'
import { editorSample } from '../utils/sample'
import { AuditLog } from './AuditLog'

const actor = {
  kind: 'editor',
  id: '8f2525a1-b931-4f69-ad4c-29a53cfe0fdc',
  displayName: 'Марина Горина',
} as const

const meta = {
  title: 'Editor/AuditLog',
  component: AuditLog,
  decorators: [editorSample],
  args: {
    timeZone: auction.timeZone,
    events: [
      {
        id: 'cdbccc29-557c-42d7-ae1d-50cc21a83c83',
        actor,
        recordedAt: '2026-12-27T16:10:00Z',
        action: 'schedule_resume',
        result: 'schedule_updated',
        reason: 'Проверены оба канала. Объявили старт в 19:30',
        lotId: null,
      },
      {
        id: 'd43fd773-f1c7-46e7-9e93-dc4e24dcf476',
        actor,
        recordedAt: live.serverNow,
        action: 'pause',
        result: 'active_lot_cancelled',
        reason: 'Покупатели не получают обновления цены',
        lotId: live.activeLot?.lotId ?? null,
      },
    ],
  },
} satisfies Meta<typeof AuditLog>

export default meta
type Story = StoryObj<typeof meta>
export const Auction: Story = {}
export const Order: Story = {
  args: {
    events: [
      {
        id: '7cdc7de8-b38e-4457-a7b6-cfee011fe706',
        actor: { kind: 'system' },
        recordedAt: '2026-12-30T16:08:00Z',
        action: 'reconciliation_result',
        result: 'needs_review',
        reason: 'Сумма отличается от заказа',
        moneyOperationId: operation.id,
        moneyOperationStatus: 'reconciling',
      },
      {
        id: '6136f871-bafc-437b-ab34-250cb48963b8',
        actor,
        recordedAt: operation.updatedAt,
        action: 'reconciliation_requested',
        result: 'queued',
        reason: 'Нет ответа от провайдера',
        moneyOperationId: operation.id,
        moneyOperationStatus: null,
      },
    ],
  },
}
export const Empty: Story = { args: { events: [] } }
