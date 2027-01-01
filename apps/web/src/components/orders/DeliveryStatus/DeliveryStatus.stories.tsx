import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import { claim, delivered, paid, timeZone } from '../utils/fixtures'
import type { BuyerOrder } from '../utils/types'
import { DeliveryStatus } from './DeliveryStatus'

function shipment(
  status: BuyerOrder['order']['shipment']['status'],
): BuyerOrder {
  return {
    ...paid,
    actions: ['open_claim', 'contact_support'],
    order: {
      ...paid.order,
      shipment: { ...delivered.order.shipment, status, deliveredAt: null },
    },
  }
}

const disputed: BuyerOrder = {
  ...delivered,
  actions: ['contact_support'],
  order: { ...delivered.order, openClaimId: claim.id, payoutStatus: 'blocked' },
}

const refunded: BuyerOrder = {
  ...delivered,
  order: { ...delivered.order, status: 'cancelled', refundStatus: 'succeeded' },
  actions: ['contact_support'],
}

const meta = {
  title: 'Orders/DeliveryStatus',
  component: DeliveryStatus,
  decorators: [sample],
  args: {
    buyer: paid,
    nowMs: Date.parse('2027-01-15T16:00:00Z'),
    timeZone,
    onRequestCancellation: fn(),
    onOpenClaim: fn(),
    onAddEvidence: fn(),
    onHelp: fn(),
  },
} satisfies Meta<typeof DeliveryStatus>

export default meta
type Story = StoryObj<typeof meta>

export const AwaitingShipment: Story = {
  args: { nowMs: Date.parse('2027-01-10T16:00:00Z') },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Запросить отмену' }),
    )
    await expect(args.onRequestCancellation).toHaveBeenCalledTimes(1)
  },
}
export const CancellationPending: Story = {
  args: {
    buyer: {
      ...paid,
      order: { ...paid.order, status: 'cancelling', fulfillmentHold: true },
      actions: ['contact_support'],
    },
    cancellation: {
      id: 'da9110b8-897d-40e6-a58c-303b9d1c5f8c',
      orderId: paid.order.id,
      status: 'pending_review',
      createdAt: '2027-01-15T14:00:00Z',
      resolution: null,
    },
  },
}
export const Reported: Story = { args: { buyer: shipment('reported') } }
export const InTransit: Story = { args: { buyer: shipment('in_transit') } }
export const Delayed: Story = { args: { buyer: shipment('delayed') } }
export const Lost: Story = { args: { buyer: shipment('lost') } }
export const Delivered: Story = {
  args: { buyer: delivered },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText('PK-4056-8091')).toBeVisible()
    await expect(canvas.getByText(/Срок претензии/)).toBeVisible()
    await expect(canvas.queryByText(/Срок оплаты/)).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Сообщить о проблеме' }),
    )
    await expect(args.onOpenClaim).toHaveBeenCalledTimes(1)
  },
}
export const ClaimWindowClosed: Story = {
  args: { buyer: delivered, nowMs: Date.parse('2027-01-18T12:05:00Z') },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('button')).toHaveTextContent('Нужна помощь')
    await expect(args.onOpenClaim).not.toHaveBeenCalled()
  },
}
export const ClaimOpen: Story = {
  args: {
    buyer: disputed,
    claim: { ...claim, status: 'open', resolution: null },
  },
}
export const EvidenceRequested: Story = {
  args: { buyer: disputed, claim },
  play: async ({ canvas, userEvent, args }) => {
    await expect(
      canvas.queryByRole('button', { name: 'Сообщить о проблеме' }),
    ).toBeNull()
    await expect(
      canvas.queryByRole('button', { name: 'Запросить отмену' }),
    ).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Добавить материалы' }),
    )
    await expect(args.onAddEvidence).toHaveBeenCalledWith(claim.id)
    await expect(args.onOpenClaim).not.toHaveBeenCalled()
  },
}
export const Returning: Story = { args: { buyer: shipment('returning') } }
export const Returned: Story = {
  args: { buyer: { ...shipment('returned'), actions: ['contact_support'] } },
}
export const CheckingRefund: Story = {
  args: {
    buyer: {
      ...refunded,
      order: { ...refunded.order, refundStatus: 'reconciling' },
    },
  },
}
export const Refunded: Story = {
  args: {
    buyer: refunded,
    claim: {
      ...claim,
      status: 'resolved_refund',
      resolution: 'Подтверждено повреждение товара',
    },
  },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText('Деньги возвращены')).toBeInTheDocument()
    await expect(canvas.getByText('Возврат денег одобрен')).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button'))
    await expect(args.onHelp).toHaveBeenCalledTimes(1)
    await expect(args.onAddEvidence).not.toHaveBeenCalled()
    await expect(args.onOpenClaim).not.toHaveBeenCalled()
    await expect(args.onRequestCancellation).not.toHaveBeenCalled()
  },
}

export const StaleRequestsAfterRefund: Story = {
  args: {
    buyer: refunded,
    claim,
    cancellation: CancellationPending.args?.cancellation,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Деньги возвращены')).toBeInTheDocument()
    await expect(
      canvas.queryByText('Нужны дополнительные материалы'),
    ).toBeNull()
    await expect(canvas.queryByText('Проверяем запрос на отмену')).toBeNull()
    await expect(canvas.getByRole('button')).toHaveTextContent('Нужна помощь')
  },
}

export const StaleClaim: Story = {
  args: { buyer: delivered, claim },
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByText('Нужны дополнительные материалы'),
    ).toBeNull()
    await expect(
      canvas.getByRole('button', { name: 'Сообщить о проблеме' }),
    ).toBeEnabled()
  },
}

export const StaleCancellation: Story = {
  args: { buyer: paid, cancellation: CancellationPending.args?.cancellation },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('Проверяем запрос на отмену')).toBeNull()
    await expect(
      canvas.getByRole('button', { name: 'Запросить отмену' }),
    ).toBeEnabled()
  },
}
