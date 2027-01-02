import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn } from 'storybook/test'
import { consoleLot } from '../../catalog/utils/fixtures'
import { Button } from '../../ui/Button'
import { sample } from '../../ui/utils/sample'
import {
  attempt,
  awaiting,
  checking,
  paid,
  ready,
  timeZone,
} from '../utils/fixtures'
import type { BuyerOrder, PaymentAttempt } from '../utils/types'
import { OrderSummary, type OrderSummaryProps } from './OrderSummary'

const payByMs = Date.parse(ready.order.payBy)
const inProgress: BuyerOrder = {
  ...checking,
  order: { ...checking.order, paymentStatus: 'in_progress' },
}

const checkout = {
  ...attempt,
  status: 'requires_action',
  action: {
    kind: 'redirect',
    url: 'https://checkout.example.test/pay',
    expiresAt: '2026-12-30T16:04:00Z',
  },
} satisfies PaymentAttempt

const declined = {
  ...attempt,
  status: 'failed',
  failure: { code: 'DECLINED', message: 'Declined' },
} satisfies PaymentAttempt

function Confirmation(props: OrderSummaryProps) {
  const [isConfirmed, setConfirmed] = useState(false)

  return (
    <OrderSummary
      {...props}
      buyer={isConfirmed ? paid : props.buyer}
      onCheck={(orderId, attemptId) => {
        props.onCheck(orderId, attemptId)
        setConfirmed(true)
      }}
    />
  )
}

const meta = {
  title: 'Orders/OrderSummary',
  component: OrderSummary,
  decorators: [sample],
  args: {
    lot: consoleLot,
    buyer: ready,
    nowMs: Date.parse('2026-12-30T16:03:30Z'),
    timeZone,
    onSaveContact: fn(),
    onPay: fn(),
    onCheck: fn(),
    onContinue: fn(),
  },
} satisfies Meta<typeof OrderSummary>

export default meta
type Story = StoryObj<typeof meta>

export const Won: Story = {
  args: { buyer: awaiting },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText('Ожидает оплаты')).toBeVisible()
    await expect(canvas.queryByText(/оплачен/i)).toBeNull()
    await expect(canvas.queryByRole('button', { name: /Оплатить/ })).toBeNull()
    await expect(canvas.getByText(/72 часа/)).toBeVisible()
    await expect(payByMs - Date.parse(awaiting.order.finalizedAt)).toBe(
      72 * 60 * 60 * 1000,
    )
    const name = canvas.getByLabelText('Имя получателя')
    await userEvent.type(name, '   {Enter}')
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Введите имя',
    )
    await expect(args.onSaveContact).not.toHaveBeenCalled()
    await userEvent.type(name, 'Анна Ветрова {Enter}')
    await expect(args.onSaveContact).toHaveBeenCalledWith({
      recipientName: 'Анна Ветрова',
      recipientPhone: null,
    })
    await expect(args.onSaveContact).toHaveBeenCalledTimes(1)
  },
}
export const ContactPending: Story = {
  args: { buyer: awaiting, pending: 'contact' },
}
export const ContactError: Story = {
  args: { buyer: awaiting, error: 'Не удалось сохранить получателя' },
}
export const ReadyToPay: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const button = canvas.getByRole('button', { name: /Оплатить/ })
    await userEvent.click(button)
    await expect(args.onPay).toHaveBeenCalledWith(ready.order.id)
    await expect(args.onPay).toHaveBeenCalledTimes(1)
  },
}
export const Starting: Story = {
  args: { pending: 'payment' },
  play: async ({ canvas, userEvent, args }) => {
    const button = canvas.getByRole('button', { name: 'Готовим оплату' })
    await expect(button).toBeDisabled()
    await userEvent.click(button)
    await expect(args.onPay).not.toHaveBeenCalled()
  },
}
export const Preparing: Story = {
  args: { buyer: inProgress, attempt: { ...attempt, status: 'preparing' } },
}
export const Checkout: Story = {
  args: { buyer: inProgress, attempt: checkout },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Продолжить оплату' }),
    )
    await expect(args.onContinue).toHaveBeenCalledWith(checkout.action)
    await expect(args.onPay).not.toHaveBeenCalled()
  },
}
export const ExpiredCheckout: Story = {
  args: {
    buyer: inProgress,
    attempt: checkout,
    nowMs: Date.parse(checkout.action.expiresAt),
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByRole('button', { name: /оплат/i })).toBeNull()
    await expect(canvas.getByText('Проверяем оплату')).toBeVisible()
    await expect(args.onContinue).not.toHaveBeenCalled()
  },
}
export const Processing: Story = {
  args: { buyer: inProgress, attempt: { ...attempt, status: 'processing' } },
}
export const Declined: Story = {
  args: {
    buyer: { ...ready, lastPaymentAttemptId: attempt.id },
    attempt: declined,
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Платёж отклонён')
    await userEvent.click(
      canvas.getByRole('button', { name: /Повторить оплату/ }),
    )
    await expect(args.onPay).toHaveBeenCalledWith(ready.order.id)
  },
}
export const Unknown: Story = {
  args: { buyer: checking, attempt },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText('Проверяем оплату')).toBeVisible()
    await expect(canvas.getAllByRole('button')).toHaveLength(1)
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить статус' }),
    )
    await expect(args.onCheck).toHaveBeenCalledWith(
      checking.order.id,
      attempt.id,
    )
    await expect(args.onPay).not.toHaveBeenCalled()
  },
}
export const LostResponse: Story = {
  args: { hasUnknownPayment: true, error: 'Не удалось получить ответ' },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить статус' }),
    )
    await expect(args.onCheck).toHaveBeenCalledWith(ready.order.id, null)
    await expect(args.onPay).not.toHaveBeenCalled()
  },
}
export const Checking: Story = {
  args: { buyer: checking, attempt, pending: 'check' },
}
export const ExpiredWithoutAttempt: Story = {
  args: { nowMs: payByMs },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Срок оплаты истёк')).toBeVisible()
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(args.onPay).not.toHaveBeenCalled()
  },
}
export const ExpiredWithAttempt: Story = {
  args: { buyer: checking, attempt, nowMs: payByMs },
}
export const DeadlineWithValidLink: Story = {
  args: {
    buyer: inProgress,
    nowMs: payByMs,
    attempt: {
      ...checkout,
      action: { ...checkout.action, expiresAt: '2026-12-30T16:10:00Z' },
    },
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByText('Проверяем оплату')).toBeVisible()
    await expect(canvas.getAllByRole('button')).toHaveLength(1)
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить статус' }),
    )
    await expect(args.onCheck).toHaveBeenCalledWith(
      inProgress.order.id,
      attempt.id,
    )
    await expect(args.onContinue).not.toHaveBeenCalled()
    await expect(args.onPay).not.toHaveBeenCalled()
  },
}
export const DeadlineWhilePreparing: Story = {
  args: { ...Preparing.args, nowMs: payByMs },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Проверяем оплату')).toBeVisible()
    await expect(
      canvas.getByRole('button', { name: 'Обновить статус' }),
    ).toBeVisible()
    await expect(canvas.getAllByRole('button')).toHaveLength(1)
  },
}
export const LateConfirmation: Story = {
  args: ExpiredWithAttempt.args,
  render: (args) => <Confirmation {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText('Проверяем оплату')).toBeVisible()
    await expect(canvas.queryByRole('button', { name: /оплат/i })).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить статус' }),
    )
    await expect(args.onCheck).toHaveBeenCalledWith(paid.order.id, attempt.id)
    await expect(canvas.getByText('Заказ оплачен')).toBeVisible()
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(args.onPay).not.toHaveBeenCalled()
  },
}
export const Paid: Story = {
  args: { buyer: paid, nowMs: Date.parse('2026-12-30T17:00:00Z') },
}
export const LongReceipt: Story = {
  args: {
    lot: {
      ...consoleLot,
      title:
        'Коллекционная консоль с набором редких картриджей и оригинальной упаковкой',
    },
    buyer: {
      ...ready,
      order: {
        ...ready.order,
        lotPriceMinor: Number.MAX_SAFE_INTEGER - ready.order.deliveryMinor,
        totalMinor: Number.MAX_SAFE_INTEGER,
      },
    },
  },
}
export const StaleCheckout: Story = {
  args: {
    buyer: inProgress,
    attempt: { ...checkout, id: 'da9110b8-897d-40e6-a58c-303b9d1c5f9a' },
  },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.queryByRole('button', { name: /оплат/i })).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить статус' }),
    )
    await expect(args.onCheck).toHaveBeenCalledWith(
      inProgress.order.id,
      attempt.id,
    )
    await expect(args.onContinue).not.toHaveBeenCalled()
  },
}
export const OtherOrder: Story = {
  args: {
    buyer: inProgress,
    attempt: { ...checkout, orderId: 'da9110b8-897d-40e6-a58c-303b9d1c5f9a' },
  },
  play: StaleCheckout.play,
}
export const ContactSaved: Story = {
  args: {
    buyer: {
      ...ready,
      actions: ['set_fulfillment_contact', 'contact_support'],
    },
  },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.queryByRole('button', { name: /Оплатить/ })).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Изменить получателя' }),
    )
    await expect(canvas.getByLabelText('Имя получателя')).toHaveValue(
      'Анна Ветрова',
    )
    const phone = canvas.getByLabelText('Телефон')
    await userEvent.type(phone, ' ' + '1'.repeat(40) + '{Enter}')
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Введите телефон',
    )
    await expect(args.onSaveContact).not.toHaveBeenCalled()
    await userEvent.clear(phone)
    await userEvent.type(phone, ' +7 900 000 00 01 {Enter}')
    await expect(args.onSaveContact).toHaveBeenCalledWith({
      recipientName: 'Анна Ветрова',
      recipientPhone: '+7 900 000 00 01',
    })
  },
}

export const PreviousOrderResponse: Story = {
  args: {
    buyer: ready,
    attempt: { ...checkout, orderId: 'da9110b8-897d-40e6-a58c-303b9d1c5f9a' },
  },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.queryByText('Проверяем оплату')).toBeNull()
    await expect(
      canvas.queryByRole('button', { name: 'Продолжить оплату' }),
    ).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: /^Оплатить/ }))
    await expect(args.onPay).toHaveBeenCalledWith(ready.order.id)
    await expect(args.onContinue).not.toHaveBeenCalled()
  },
}

export const OrderNeedsRefresh: Story = {
  args: { buyer: ready, attempt: checkout },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText('Проверяем оплату')).toBeVisible()
    await expect(canvas.queryByRole('button', { name: /оплат/i })).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить статус' }),
    )
    await expect(args.onCheck).toHaveBeenCalledWith(ready.order.id, null)
  },
}

export const AmountMismatch: Story = {
  args: {
    buyer: inProgress,
    attempt: { ...checkout, amountMinor: checkout.amountMinor + 1 },
  },
  play: StaleCheckout.play,
}

function unsuccessful(
  status: 'failed' | 'cancelled' | 'expired',
  message: string,
): Story {
  return {
    args: {
      buyer: { ...ready, lastPaymentAttemptId: attempt.id },
      attempt: { ...attempt, status, failure: null },
    },
    play: async ({ canvas, userEvent, args }) => {
      await expect(canvas.getByRole('alert')).toHaveTextContent(message)
      await userEvent.click(
        canvas.getByRole('button', { name: /Повторить оплату/ }),
      )
      await expect(args.onPay).toHaveBeenCalledWith(ready.order.id)
    },
  }
}

export const FailedWithoutCode = unsuccessful('failed', 'Платёж не прошёл')
export const CancelledWithoutCode = unsuccessful('cancelled', 'Платёж отменён')
export const ExpiredWithoutCode = unsuccessful('expired', 'Срок попытки истёк')

function RestoreAttempt(props: OrderSummaryProps) {
  const [isLoaded, setLoaded] = useState(false)

  return (
    <OrderSummary
      {...props}
      attempt={isLoaded ? declined : undefined}
      onCheck={(orderId, attemptId) => {
        props.onCheck(orderId, attemptId)
        setLoaded(attemptId === declined.id)
      }}
    />
  )
}

export const RestoreDeclinedAttempt: Story = {
  args: { buyer: { ...ready, lastPaymentAttemptId: declined.id } },
  render: (args) => <RestoreAttempt {...args} />,
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.queryByRole('button', { name: /оплат/i })).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить статус' }),
    )
    await expect(args.onCheck).toHaveBeenCalledWith(ready.order.id, declined.id)
    await expect(canvas.getByRole('alert')).toHaveTextContent('Платёж отклонён')
    await userEvent.click(
      canvas.getByRole('button', { name: /Повторить оплату/ }),
    )
    await expect(args.onPay).toHaveBeenCalledWith(ready.order.id)
  },
}

export const LostResponseAfterDecline: Story = {
  args: { ...Declined.args, hasUnknownPayment: true },
  play: LostResponse.play,
}

const otherOrder = {
  ...ready,
  order: { ...ready.order, id: 'da9110b8-897d-40e6-a58c-303b9d1c5f9a' },
  fulfillmentContact: { recipientName: 'Иван' },
}

function ChangeOrder(props: OrderSummaryProps) {
  const [hasSwitched, setSwitched] = useState(false)

  return (
    <>
      <Button variant="secondary" onClick={() => setSwitched(true)}>
        Открыть другой заказ
      </Button>
      <OrderSummary {...props} buyer={hasSwitched ? otherOrder : ready} />
    </>
  )
}

export const SwitchWhileEditing: Story = {
  render: (args) => <ChangeOrder {...args} />,
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Изменить получателя' }),
    )
    await userEvent.type(canvas.getByLabelText('Имя получателя'), 'а')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Открыть другой заказ' }),
    )
    await expect(canvas.queryByLabelText('Имя получателя')).toBeNull()
    await expect(canvas.getByText(/Получатель · Иван/)).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: /^Оплатить/ }))
    await expect(args.onPay).toHaveBeenCalledWith(otherOrder.order.id)
    await expect(args.onSaveContact).not.toHaveBeenCalled()
  },
}
