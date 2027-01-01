import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn } from 'storybook/test'
import { auction, unsold, withdrawn } from '../../catalog/utils/fixtures'
import { sample } from '../../ui/utils/sample'
import { leading, locked, soldAfterRaise } from '../utils/fixtures'
import type { Participation } from '../utils/types'
import { LotResult, type LotResultProps } from './LotResult'

const winner = {
  ...leading,
  live: soldAfterRaise,
  serverNow: soldAfterRaise.outcome.finalizedAt,
  myStatus: 'won',
  actions: ['contact_support'],
  orderAvailability: 'preparing',
  payBy: '2026-12-30T16:04:30Z',
} satisfies Participation

const available = {
  ...winner,
  actions: ['open_order', 'contact_support'],
  orderAvailability: 'available',
  orderId: '79f42c25-d95d-4395-a8bc-94d625ffb570',
} satisfies Participation

function RetryExample(props: LotResultProps) {
  const [isAvailable, setAvailable] = useState(false)

  return (
    <LotResult
      {...props}
      participation={isAvailable ? available : props.participation}
      onRefresh={() => {
        props.onRefresh()
        setAvailable(true)
      }}
    />
  )
}

const meta = {
  title: 'Live/LotResult',
  component: LotResult,
  decorators: [sample],
  args: {
    live: winner.live,
    participation: null,
    auctionUrl: auction.publicUrl,
    timeZone: auction.timeZone,
    onOpenOrder: fn(),
    onRefresh: fn(),
  },
} satisfies Meta<typeof LotResult>

export default meta
type Story = StoryObj<typeof meta>

export const Sold: Story = {}
export const Won: Story = {
  args: { participation: winner },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('heading')).toHaveTextContent('Вы выиграли')
    await expect(canvas.getByText('Готовим заказ')).toBeVisible()
    await expect(canvas.queryByText(/Оплачено/)).toBeNull()
    await expect(args.onOpenOrder).not.toHaveBeenCalled()
  },
}
export const OrderUnavailable: Story = {
  args: {
    participation: { ...winner, orderAvailability: 'temporarily_unavailable' },
  },
  render: (args) => <RetryExample {...args} />,
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.queryByRole('button', { name: 'Открыть заказ' }),
    ).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Проверить заказ' }),
    )
    await expect(args.onRefresh).toHaveBeenCalledTimes(1)
    await expect(canvas.getByRole('heading')).toHaveTextContent('Вы выиграли')
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть заказ' }))
    await expect(args.onOpenOrder).toHaveBeenCalledWith(available.orderId)
  },
}
export const KnownOrderUnavailable: Story = {
  args: {
    participation: {
      ...available,
      orderAvailability: 'temporarily_unavailable',
    },
  },
  render: (args) => <RetryExample {...args} />,
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText('Заказ временно недоступен')).toBeVisible()
    await expect(canvas.getByText(/Срок оплаты до/)).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Открыть заказ' }))
    await expect(args.onOpenOrder).toHaveBeenCalledWith(available.orderId)
    await expect(args.onRefresh).not.toHaveBeenCalled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Проверить заказ' }),
    )
    await expect(args.onRefresh).toHaveBeenCalledTimes(1)
    await expect(canvas.queryByText('Заказ временно недоступен')).toBeNull()
    await expect(
      canvas.queryByRole('button', { name: 'Проверить заказ' }),
    ).toBeNull()
    await expect(
      canvas.getByRole('button', { name: 'Открыть заказ' }),
    ).toBeEnabled()
  },
}
export const KnownOrderWithoutAccess: Story = {
  args: {
    participation: {
      ...available,
      orderAvailability: 'temporarily_unavailable',
      actions: ['contact_support'],
    },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Заказ временно недоступен')).toBeVisible()
    await expect(
      canvas.queryByRole('button', { name: 'Открыть заказ' }),
    ).toBeNull()
    await expect(
      canvas.getByRole('button', { name: 'Проверить заказ' }),
    ).toBeEnabled()
    await expect(args.onOpenOrder).not.toHaveBeenCalled()
  },
}
export const CheckingOrder: Story = {
  args: { participation: winner, isRefreshing: true },
}
export const OrderAvailable: Story = { args: { participation: available } }
export const Lost: Story = {
  args: {
    participation: {
      ...winner,
      myStatus: 'lost',
      lockedDelivery: locked,
      payBy: null,
      orderAvailability: 'none',
    },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(/4\s400/)
    await expect(canvas.getByRole('link')).toHaveAttribute(
      'href',
      auction.publicUrl,
    )
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(args.onOpenOrder).not.toHaveBeenCalled()
  },
}
export const Unsold: Story = {
  args: { live: unsold },
}
export const Cancelled: Story = {
  args: {
    live: {
      ...withdrawn,
      outcome: {
        ...soldAfterRaise.outcome,
        status: 'cancelled',
        finalPriceMinor: null,
        publicReason: 'The auction stopped due to a system outage.',
      },
    },
  },
}
export const Withdrawn: Story = {
  args: { live: withdrawn },
}

export const AnotherLot: Story = {
  args: {
    live: { ...winner.live, lotId: '642c7010-1fa7-4e8d-a9a7-79124e67395e' },
    participation: available,
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('heading')).toHaveTextContent('Лот продан')
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(args.onOpenOrder).not.toHaveBeenCalled()
  },
}
export const StaleParticipation: Story = {
  args: {
    live: { ...winner.live, lotVersion: winner.live.lotVersion + 1 },
    participation: available,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading')).toHaveTextContent('Лот продан')
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(canvas.queryByText(/ПВЗ/)).toBeNull()
  },
}
