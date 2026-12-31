import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import {
  now,
  quote,
  nextBidMinor,
  updatedBidMinor,
  bidStepMinor,
} from '../utils/fixtures'
import type { QuotedDelivery } from '../utils/types'
import {
  ParticipationSummary,
  type ParticipationSummaryProps,
} from './ParticipationSummary'

const expired = { ...quote, expiresAt: new Date(now).toISOString() }
const locked = { ...quote, status: 'locked', expiresAt: null } as const
const updated = {
  ...quote,
  id: 'a9346e03-e09b-42ca-93ba-f2a47814fa21',
}

function RefreshExample(props: ParticipationSummaryProps) {
  const [current, setCurrent] = useState<QuotedDelivery>(expired)

  return (
    <ParticipationSummary
      {...props}
      quote={current}
      bidMinor={current.id !== expired.id ? updatedBidMinor : props.bidMinor}
      haveTermsChanged={current.id !== expired.id}
      onRefreshQuote={() => {
        props.onRefreshQuote()
        setCurrent(updated)
      }}
    />
  )
}

function AuctionRecoveryExample(props: ParticipationSummaryProps) {
  const [hasRecovered, setRecovered] = useState(false)

  return (
    <ParticipationSummary
      {...props}
      error={hasRecovered ? undefined : props.error}
      bidMinor={hasRecovered ? updatedBidMinor : props.bidMinor}
      haveTermsChanged={hasRecovered}
      onRefreshAuction={() => {
        props.onRefreshAuction?.()
        setRecovered(true)
      }}
    />
  )
}

const meta = {
  title: 'Participation/ParticipationSummary',
  component: ParticipationSummary,
  decorators: [sample],
  args: {
    quote,
    bidMinor: nextBidMinor,
    bidStepMinor,
    nowMs: now,
    onRefreshQuote: fn(),
    onRefreshAuction: fn(),
    onConfirmTerms: fn(),
    onChangePoint: fn(),
  },
} satisfies Meta<typeof ParticipationSummary>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Expired: Story = { args: { quote: expired } }
export const Loading: Story = { args: { isRefreshing: true } }
export const Error: Story = {
  args: { error: 'Не удалось обновить расчёт. Попробуйте ещё раз.' },
}
export const TermsChanged: Story = {
  args: { haveTermsChanged: true, quote: updated, bidMinor: updatedBidMinor },
}
export const Refresh: Story = {
  render: (args) => <RefreshExample {...args} />,
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.queryByRole('button', { name: /Подтвердить сумму/ }),
    ).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить расчёт' }),
    )
    await expect(args.onRefreshQuote).toHaveBeenCalledTimes(1)
    await expect(args.onRefreshAuction).not.toHaveBeenCalled()
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Условия изменились',
    )
    await expect(args.onConfirmTerms).not.toHaveBeenCalled()
    await userEvent.click(
      canvas.getByRole('button', { name: /Подтвердить сумму.*4\s950/ }),
    )
    await expect(args.onConfirmTerms).toHaveBeenCalledTimes(1)
    await expect(args.onConfirmTerms).toHaveBeenCalledWith({
      deliveryQuoteId: updated.id,
      bidMinor: updatedBidMinor,
    })
  },
}
export const Locked: Story = {
  args: { quote: locked },
  play: async ({ canvas, args }) => {
    await expect(
      canvas.queryByRole('button', { name: /Изменить пункт/ }),
    ).toBeNull()
    await expect(canvas.queryByRole('button', { name: /Обновить/ })).toBeNull()
    await expect(canvas.getByRole('status')).toHaveTextContent('зафиксированы')
    await expect(args.onChangePoint).not.toHaveBeenCalled()
  },
}
export const LockedRefreshing: Story = {
  args: { quote: locked, isRefreshing: true },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText(/350\s*₽/)).toBeVisible()
    await expect(
      canvas.getByRole('button', { name: 'Обновляем данные торгов' }),
    ).toBeDisabled()
    await expect(
      canvas.queryByRole('button', {
        name: /Подтвердить сумму|Обновить расчёт|Изменить пункт/,
      }),
    ).toBeNull()
    await expect(args.onRefreshQuote).not.toHaveBeenCalled()
  },
}
export const LockedRecovery: Story = {
  args: { quote: locked, error: 'Не удалось обновить данные торгов' },
  render: (args) => <AuctionRecoveryExample {...args} />,
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Не удалось обновить данные торгов',
    )
    await expect(canvas.getByText(/350\s*₽/)).toBeVisible()
    await expect(canvas.getByText(/4\s750\s*₽/)).toBeVisible()
    await expect(
      canvas.queryByRole('button', {
        name: /Подтвердить сумму|Обновить расчёт|Изменить пункт/,
      }),
    ).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить данные торгов' }),
    )
    await expect(args.onRefreshAuction).toHaveBeenCalledTimes(1)
    await expect(args.onRefreshQuote).not.toHaveBeenCalled()
    await expect(args.onChangePoint).not.toHaveBeenCalled()
    await expect(args.onConfirmTerms).not.toHaveBeenCalled()
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(canvas.getByText(/350\s*₽/)).toBeVisible()
    await userEvent.click(
      canvas.getByRole('button', { name: /Подтвердить сумму.*4\s950/ }),
    )
    await expect(args.onConfirmTerms).toHaveBeenCalledWith({
      deliveryQuoteId: locked.id,
      bidMinor: updatedBidMinor,
    })
  },
}
export const LargeTotal: Story = {
  args: {
    bidMinor: 9_000_000_000_000_000,
    quote: {
      ...quote,
      pickupPoint: {
        ...quote.pickupPoint,
        address:
          'улица Героев Сталинградской битвы, дом 82, корпус 3, помещение 15',
      },
    },
  },
}
export const UnsafeTotal: Story = {
  args: { bidMinor: Number.MAX_SAFE_INTEGER - bidStepMinor },
  play: async ({ canvas, args }) => {
    await expect(
      canvas.queryByRole('button', { name: /Подтвердить сумму/ }),
    ).toBeNull()
    await expect(args.onConfirmTerms).not.toHaveBeenCalled()
  },
}
export const UnsafeNextBid: Story = {
  args: {
    bidMinor: Number.MAX_SAFE_INTEGER - bidStepMinor + 1,
    quote: { ...quote, priceMinor: 0 },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Превышен предел')
    await expect(
      canvas.queryByRole('button', { name: /Подтвердить сумму/ }),
    ).toBeNull()
    await expect(args.onConfirmTerms).not.toHaveBeenCalled()
  },
}
