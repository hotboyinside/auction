import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, waitFor } from 'storybook/test'
import { auction, operation, order, reconciliation } from '../utils/fixtures'
import { editorSample } from '../utils/sample'
import { ReconciliationPanel } from './ReconciliationPanel'

const previous = {
  ...operation,
  id: '0410d9ea-cfc9-47a5-b76d-6d3bf36a140e',
  status: 'failed',
  updatedAt: '2026-12-30T16:00:00Z',
} as const

const meta = {
  title: 'Editor/ReconciliationPanel',
  component: ReconciliationPanel,
  decorators: [editorSample],
  args: {
    timeZone: auction.timeZone,
    editor: order,
    operations: [operation, previous],
    requests: [],
    onRequest: fn(),
  },
} satisfies Meta<typeof ReconciliationPanel>

export default meta
type Story = StoryObj<typeof meta>
export const SelectOperation: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.selectOptions(
      canvas.getByLabelText('Операция'),
      previous.id,
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Запросить сверку' }),
    )
    await expect(canvas.getByRole('dialog')).toHaveTextContent(previous.id)
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Причина' }),
      'Есть расхождение',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))
    await waitFor(() =>
      expect(args.onRequest).toHaveBeenCalledWith(order.order.id, {
        operationId: previous.id,
        reason: 'Есть расхождение',
      }),
    )
    await expect(args.onRequest).toHaveBeenCalledTimes(1)
    await expect(canvas.queryByText('Заказ оплачен')).toBeNull()
  },
}
export const Checking: Story = {
  args: {
    requests: [
      {
        ...reconciliation,
        id: 'cddbdf4b-197a-47c6-81b2-c503daa20256',
        status: 'resolved',
      },
      reconciliation,
    ],
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByRole('button')).toBeNull()
    await waitFor(() =>
      expect(canvas.getByText('Сверяем с провайдером')).toBeVisible(),
    )
    await expect(args.onRequest).not.toHaveBeenCalled()
  },
}
export const Resolved: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.selectOptions(
      canvas.getByLabelText('Операция'),
      operation.id,
    )
    await waitFor(() =>
      expect(canvas.getByText('Сверка завершена')).toBeVisible(),
    )
    await expect(canvas.queryByRole('button')).toBeNull()
  },
  args: {
    requests: [{ ...reconciliation, status: 'resolved' }],
    operations: [{ ...operation, status: 'succeeded' }],
    editor: {
      ...order,
      order: {
        ...order.order,
        status: 'paid',
        paymentStatus: 'paid',
        paidAt: '2026-12-30T16:05:00Z',
      },
      actions: [],
      activeMoneyOperationId: null,
    },
  },
}
export const NeedsReview: Story = {
  args: { requests: [{ ...reconciliation, status: 'needs_review' }] },
}
export const MissingOperation: Story = { args: { operations: [] } }
export const Waiting: Story = { args: { isPending: true } }
export const Failed: Story = {
  args: {
    error: 'Не удалось получить ответ. Проверьте прежний запрос перед повтором',
  },
}

export const MultipleResults: Story = {
  args: {
    requests: [
      {
        ...reconciliation,
        id: '2c7d1033-b048-4d20-b8f8-44b9cd5c7c40',
        status: 'resolved',
      },
      { ...reconciliation, status: 'needs_review' },
      {
        ...reconciliation,
        id: '45ea2cf5-750c-4c6e-a96e-28147119c326',
        operationId: previous.id,
        status: 'queued',
      },
    ],
  },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText('Сверка завершена')).toBeVisible()
    await expect(canvas.getByText('Нужен ручной разбор')).toBeVisible()
    await expect(
      canvas.getByText('Запрос · ' + reconciliation.id),
    ).toBeVisible()
    await expect(canvas.queryByText('Заявка на сверку в очереди')).toBeNull()
    await userEvent.selectOptions(
      canvas.getByLabelText('Операция'),
      previous.id,
    )
    await expect(canvas.getByText('Заявка на сверку в очереди')).toBeVisible()
    await expect(canvas.queryByText('Нужен ручной разбор')).toBeNull()
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}
