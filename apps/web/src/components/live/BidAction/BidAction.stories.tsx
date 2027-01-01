import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fireEvent, fn, waitFor, within } from 'storybook/test'
import { lots } from '../../catalog/utils/fixtures'
import { options, quote, quoteFor } from '../../participation/utils/fixtures'
import { Button } from '../../ui/Button'
import { sample } from '../../ui/utils/sample'
import {
  accepted,
  bidProps,
  blocked,
  deadline,
  deadlineRejection,
  decided,
  invalidDelivery,
  leading,
  participant,
  pending,
  raised,
  rejected,
} from '../utils/fixtures'
import { BidAction, type BidActionProps } from './BidAction'

function PriceExample(props: BidActionProps) {
  const [hasChanged, setChanged] = useState(false)
  const live = hasChanged ? raised : props.live

  return (
    <>
      <BidAction
        {...props}
        live={live}
        participation={{ ...participant, live }}
      />
      <Button variant="secondary" onClick={() => setChanged(true)}>
        Обновить цену
      </Button>
    </>
  )
}

function RenewDelivery(props: BidActionProps) {
  const [delivery, setDelivery] = useState(props.quote)

  return (
    <BidAction
      {...props}
      quote={delivery}
      onChooseDelivery={() => {
        props.onChooseDelivery()
        setDelivery(quoteFor(options[1]))
      }}
    />
  )
}

const meta = {
  title: 'Live/BidAction',
  component: BidAction,
  decorators: [sample],
  args: {
    ...bidProps,
    onSubmit: fn(),
    onRetry: fn(),
    onChooseDelivery: fn(),
  },
} satisfies Meta<typeof BidAction>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Confirm: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole('button', { name: /Поставить/ })
    await userEvent.tab()
    await expect(trigger).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    const dialog = within(await canvas.findByRole('dialog'))
    await waitFor(() => expect(dialog.getByText(/4\s750/)).toBeVisible())
    await expect(dialog.getByRole('button', { name: 'Отмена' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(trigger).toHaveFocus())
    await expect(args.onSubmit).not.toHaveBeenCalled()
    await userEvent.keyboard('{Enter}')
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await expect(args.onSubmit).toHaveBeenCalledTimes(1)
    await expect(args.onSubmit).toHaveBeenCalledWith(pending.intent)
  },
}
export const Sent: Story = {
  args: { bid: { status: 'sent', request: pending } },
}
export const Checking: Story = {
  args: { bid: { status: 'checking', request: pending }, live: raised },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Проверяем ставку',
    )
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(args.onSubmit).not.toHaveBeenCalled()
    await expect(args.onRetry).not.toHaveBeenCalled()
  },
}
export const Unknown: Story = {
  args: { bid: { status: 'unknown', request: pending }, live: raised },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Повторить ту же заявку' }),
    )
    await expect(args.onRetry).toHaveBeenCalledTimes(1)
    await expect(args.onRetry).toHaveBeenCalledWith(pending)
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const Accepted: Story = {
  args: {
    live: raised,
    participation: leading,
    bid: decided(accepted),
  },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Повысить до/ }))
    const dialog = within(await canvas.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: /Подтвердить/ }))
    await expect(args.onSubmit).toHaveBeenCalledWith({
      amountMinor: raised.nextBidMinor,
      deliveryQuoteId: leading.lockedDelivery.id,
    })
  },
}
export const Rejected: Story = {
  args: {
    live: raised,
    participation: { ...participant, live: raised },
    bid: decided(rejected),
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Цена изменилась')
    await expect(
      canvas.getByRole('button', { name: /Поставить 4\s600/ }),
    ).toBeEnabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const PriceChanged: Story = {
  render: (args) => <PriceExample {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    const change = canvas.getByRole('button', { name: 'Обновить цену' })
    await userEvent.click(canvas.getByRole('button', { name: /Поставить/ }))
    await waitFor(() => expect(canvas.getByRole('dialog')).toBeVisible())
    await fireEvent.click(change)
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    const next = canvas.getByRole('button', { name: /Поставить 4\s600/ })
    await expect(next).toHaveFocus()
    await expect(args.onSubmit).not.toHaveBeenCalled()
    await userEvent.keyboard('{Enter}')
    const dialog = within(await canvas.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: /Подтвердить/ }))
    await expect(args.onSubmit).toHaveBeenCalledTimes(1)
    await expect(args.onSubmit).toHaveBeenCalledWith({
      ...pending.intent,
      amountMinor: raised.nextBidMinor,
    })
  },
}
export const StaleParticipation: Story = {
  args: { live: raised },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('button')).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const ExpiredQuote: Story = {
  args: {
    quote: { ...quote, expiresAt: participant.serverNow },
    participation: { ...participant, actions: ['choose_delivery'] },
  },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: /Обновить расчёт/ }),
    )
    await expect(args.onChooseDelivery).toHaveBeenCalledTimes(1)
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const InvalidDelivery: Story = {
  args: { bid: invalidDelivery },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('обновите расчёт')
    await expect(canvas.getByRole('button')).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const DeliveryRenewal: Story = {
  args: {
    bid: invalidDelivery,
    participation: { ...participant, actions: ['choose_delivery', 'bid'] },
  },
  render: (args) => <RenewDelivery {...args} />,
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.queryByRole('button', { name: /Поставить/ })).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: /Обновить расчёт/ }),
    )
    await expect(args.onChooseDelivery).toHaveBeenCalledTimes(1)
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(args.onSubmit).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: /Поставить/ }))
    const dialog = within(await canvas.findByRole('dialog'))
    await waitFor(() =>
      expect(dialog.getByText(/Почтовая улица/)).toBeVisible(),
    )
    await userEvent.click(dialog.getByRole('button', { name: /Подтвердить/ }))
    await expect(args.onSubmit).toHaveBeenCalledTimes(1)
    await expect(args.onSubmit).toHaveBeenCalledWith({
      ...pending.intent,
      deliveryQuoteId: quoteFor(options[1]).id,
    })
  },
}

export const Blocked: Story = {
  args: { bid: blocked },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('ограничено')
    await expect(canvas.getByRole('button')).toBeDisabled()
  },
}

export const AccessRestored: Story = {
  args: {
    bid: blocked,
    participation: {
      ...participant,
      latestBidRequestId: blocked.decision.id,
      serverNow: '2026-12-27T16:03:05.000Z',
    },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(
      canvas.getByRole('button', { name: /Поставить/ }),
    ).toBeEnabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const DeadlineBeforeTimer: Story = {
  args: {
    nowMs: deadline - 500,
    bid: decided(deadlineRejection),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button')).toBeDisabled()
  },
}

export const RetryAfterLotChange: Story = {
  args: {
    live: { ...bidProps.live, lotId: lots[2]!.id },
    bid: { status: 'unknown', request: pending },
  },
  play: async ({ canvas, args, userEvent }) => {
    const button = canvas.getByRole('button')
    await expect(button).toBeDisabled()
    await userEvent.click(button)
    await expect(args.onRetry).not.toHaveBeenCalled()
  },
}

export const UnsafeAmount: Story = {
  args: { live: { ...bidProps.live, nextBidMinor: Number.MAX_SAFE_INTEGER } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Превышен предел')
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const DecisionBeforeSnapshot: Story = {
  args: { bid: decided(accepted) },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Ставка принята')
    await expect(canvas.getByRole('button')).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const Confirmation: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Поставить/ }))
    const dialog = within(await canvas.findByRole('dialog'))
    await waitFor(() => expect(dialog.getByText(/4\s750/)).toBeVisible())
  },
}
