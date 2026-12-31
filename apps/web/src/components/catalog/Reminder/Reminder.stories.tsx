import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fireEvent, fn, waitFor, within } from 'storybook/test'
import { Button } from '../../ui/Button'
import { sample } from '../../ui/utils/sample'
import { auction, subscription, target } from '../utils/fixtures'
import { Reminder, type ReminderProps } from './Reminder'

const email = 'vera@example.com'
const replacementId = 'c0d8be16-0292-465a-80c2-953d52092193'

function TargetSwitch(args: ReminderProps) {
  const [current, setCurrent] = useState(args.target)

  return (
    <>
      <Reminder {...args} target={current} />
      <Button
        variant="secondary"
        onClick={() =>
          setCurrent({ targetType: 'lot', targetId: replacementId })
        }
      >
        Другой лот
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          setCurrent({ targetType: 'auction', targetId: replacementId })
        }
      >
        Аукцион
      </Button>
    </>
  )
}

function SubscriptionRefresh(args: ReminderProps) {
  const [id, setId] = useState(subscription.id)

  return (
    <>
      <Reminder {...args} subscription={{ ...subscription, id }} />
      <Button variant="secondary" onClick={() => setId(replacementId)}>
        Обновить подписку
      </Button>
    </>
  )
}

function Example(args: ReminderProps) {
  const [request, setRequest] = useState(args.subscription)

  return (
    <Reminder
      {...args}
      subscription={request}
      onSubscribe={(input) => {
        args.onSubscribe(input)
        setRequest({
          ...subscription,
          status: input.email ? 'awaiting_email_confirmation' : 'subscribed',
        })
      }}
      error={request === args.subscription ? args.error : undefined}
      onUnsubscribe={
        request &&
        typeof request === 'object' &&
        request.status === 'awaiting_email_confirmation'
          ? undefined
          : (id) => {
              args.onUnsubscribe?.(id)
              setRequest('unsubscribed')
            }
      }
    />
  )
}

const meta = {
  title: 'Catalog/Reminder',
  component: Reminder,
  decorators: [sample],
  args: {
    target,
    subscription: null,
    isGuest: true,
    onSubscribe: fn(),
    onUnsubscribe: fn(),
  },
  render: (args) => <Example {...args} />,
} satisfies Meta<typeof Reminder>

export default meta
type Story = StoryObj<typeof meta>

export const GuestLot: Story = {}
export const GuestAuction: Story = {
  args: { target: { targetType: 'auction', targetId: auction.id } },
}
export const Subscribe: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.tab()
    await expect(canvas.getByRole('textbox')).toHaveFocus()
    await userEvent.keyboard(email + '{Enter}')
    await expect(args.onSubscribe).toHaveBeenCalledTimes(1)
    await expect(args.onSubscribe).toHaveBeenCalledWith({ ...target, email })
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Подтвердите email',
    )
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(canvas.queryByRole('textbox')).toBeNull()
  },
}
export const Account: Story = {
  args: {
    isGuest: false,
    target: { targetType: 'auction', targetId: auction.id },
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.queryByRole('textbox')).toBeNull()
    await userEvent.click(canvas.getByRole('button'))
    await expect(args.onSubscribe).toHaveBeenCalledTimes(1)
    await expect(args.onSubscribe).toHaveBeenCalledWith(args.target)
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Напоминание включено',
    )
  },
}
export const InvalidEmail: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const input = canvas.getByRole('textbox')
    const description =
      'Сначала пришлём ссылку для подтверждения. Аккаунт не создаётся'

    await expect(input).toHaveAccessibleDescription(description)
    await userEvent.click(canvas.getByRole('button'))
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Введите email',
    )
    await expect(input).toHaveFocus()
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await expect(canvas.getByText(description)).toBeVisible()
    await expect(input).toHaveAccessibleDescription(
      description + ' Введите email',
    )

    await userEvent.type(input, 'vera@host{Enter}')
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Введите email в формате name@example.com',
    )
    await expect(args.onSubscribe).not.toHaveBeenCalled()

    await userEvent.type(input, '.test')
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(input).toHaveAttribute('aria-invalid', 'false')
    await expect(input).toHaveAccessibleDescription(description)
    await userEvent.keyboard('{Enter}')
    await expect(args.onSubscribe).toHaveBeenCalledTimes(1)
    await expect(args.onSubscribe).toHaveBeenCalledWith({
      ...target,
      email: 'vera@host.test',
    })
  },
}
export const TargetChanged: Story = {
  render: (args) => <TargetSwitch {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    const input = () => canvas.getByRole('textbox')
    await userEvent.type(input(), 'vera{Enter}')
    await expect(input()).toHaveAttribute('aria-invalid', 'true')

    await userEvent.click(canvas.getByRole('button', { name: 'Другой лот' }))
    await expect(input()).toHaveValue('')
    await expect(input()).toHaveAttribute('aria-invalid', 'false')
    await expect(canvas.queryByRole('alert')).toBeNull()

    await userEvent.type(input(), email)
    await userEvent.click(canvas.getByRole('button', { name: 'Другой лот' }))
    await expect(input()).toHaveValue(email)
    await userEvent.click(canvas.getByRole('button', { name: 'Аукцион' }))
    await expect(input()).toHaveValue('')
    await expect(args.onSubscribe).not.toHaveBeenCalled()

    await userEvent.type(input(), email + '{Enter}')
    await expect(args.onSubscribe).toHaveBeenCalledTimes(1)
    await expect(args.onSubscribe).toHaveBeenCalledWith({
      targetType: 'auction',
      targetId: replacementId,
      email,
    })
  },
}
export const AwaitingEmailConfirmation: Story = {
  args: {
    subscription: { ...subscription, status: 'awaiting_email_confirmation' },
  },
}
export const Subscribed: Story = { args: { subscription } }
export const ConfirmUnsubscribe: Story = {
  args: { subscription },
  play: async ({ canvas, args, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Отключить напоминание' })
    await userEvent.tab()
    await expect(button).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    const dialog = within(await canvas.findByRole('dialog'))
    await expect(dialog.getByRole('button', { name: 'Оставить' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(button).toHaveFocus())
    await expect(args.onUnsubscribe).not.toHaveBeenCalled()
    await userEvent.click(button)
    await userEvent.click(
      within(await canvas.findByRole('dialog')).getByRole('button', {
        name: 'Отключить',
      }),
    )
    await expect(args.onUnsubscribe).toHaveBeenCalledTimes(1)
    await expect(args.onUnsubscribe).toHaveBeenCalledWith(subscription.id)
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Напоминание отключено',
    )
    await expect(canvas.queryByRole('dialog')).toBeNull()
    await expect(canvas.getByRole('status')).toHaveFocus()
    await expect(args.onSubscribe).not.toHaveBeenCalled()
  },
}
export const SubscriptionChanged: Story = {
  render: (args) => <SubscriptionRefresh {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    const refresh = canvas.getByRole('button', { name: 'Обновить подписку' })
    const open = () =>
      userEvent.click(
        canvas.getByRole('button', { name: 'Отключить напоминание' }),
      )

    await open()
    await waitFor(() => expect(canvas.getByRole('dialog')).toBeVisible())
    // Имитируем фоновое обновление данных, пока модальное окно открыто.
    await fireEvent.click(refresh)
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    await expect(args.onUnsubscribe).not.toHaveBeenCalled()

    await open()
    const dialog = within(await canvas.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Отключить' }))
    await expect(args.onUnsubscribe).toHaveBeenCalledTimes(1)
    await expect(args.onUnsubscribe).toHaveBeenCalledWith(replacementId)
  },
}
export const Unsubscribed: Story = { args: { subscription: 'unsubscribed' } }
export const Sent: Story = {
  args: { subscription: 'sent' },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(args.onUnsubscribe).not.toHaveBeenCalled()
  },
}
export const Subscribing: Story = {
  args: { isPending: true },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole('textbox')).toBeDisabled()
    await userEvent.click(canvas.getByRole('button'))
    await expect(args.onSubscribe).not.toHaveBeenCalled()
  },
}
export const Unsubscribing: Story = {
  args: { subscription, isPending: true },
  play: async ({ canvas, args, userEvent }) => {
    const button = canvas.getByRole('button')
    await expect(button).toBeDisabled()
    await userEvent.click(button)
    await expect(canvas.queryByRole('dialog')).toBeNull()
    await expect(args.onUnsubscribe).not.toHaveBeenCalled()
  },
}
export const Error: Story = {
  args: { error: 'Не удалось включить напоминание. Попробуйте ещё раз.' },
}
export const Retry: Story = {
  args: { error: 'Не удалось включить напоминание. Попробуйте ещё раз.' },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox'), email)
    await userEvent.click(canvas.getByRole('button'))
    await expect(args.onSubscribe).toHaveBeenCalledTimes(1)
    await expect(args.onSubscribe).toHaveBeenCalledWith({ ...target, email })
  },
}
export const UnsubscribeError: Story = {
  args: {
    subscription,
    error: 'Не удалось отключить напоминание. Попробуйте ещё раз.',
  },
}
