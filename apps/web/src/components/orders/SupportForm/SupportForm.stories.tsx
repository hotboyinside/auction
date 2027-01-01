import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import { ready, ticket } from '../utils/fixtures'
import { SupportForm, type SupportFormProps } from './SupportForm'

const guest = { lotId: ready.order.lotId }
const order = { orderId: ready.order.id }
const error = 'Не удалось отправить обращение'

function Example(props: SupportFormProps) {
  const [status, setStatus] = useState<'ready' | 'error' | 'created'>('ready')

  return (
    <SupportForm
      {...props}
      ticket={status === 'created' ? ticket : undefined}
      error={status === 'error' ? error : undefined}
      onSubmit={(input) => {
        props.onSubmit(input)
        setStatus(status === 'ready' ? 'error' : 'created')
      }}
    />
  )
}

const meta = {
  title: 'Orders/SupportForm',
  component: SupportForm,
  decorators: [sample],
  args: { target: guest, onSubmit: fn() },
} satisfies Meta<typeof SupportForm>

export default meta
type Story = StoryObj<typeof meta>

export const Guest: Story = {}
export const Order: Story = { args: { target: order } }
export const Sending: Story = {
  args: { isPending: true },
  play: async ({ canvas, userEvent, args }) => {
    const button = canvas.getByRole('button', { name: 'Отправляем' })
    await expect(button).toBeDisabled()
    await userEvent.dblClick(button)
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const Error: Story = { args: { error } }
export const GuestRetry: Story = {
  render: (args) => <Example {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    const email = 'reader@example.test'
    const message = 'Когда начнутся торги?'
    const input = canvas.getByLabelText('Электронная почта')
    await userEvent.type(input, 'reader')
    await userEvent.type(canvas.getByLabelText('Вопрос о лоте'), message)
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить обращение' }),
    )
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Введите email',
    )
    await expect(args.onSubmit).not.toHaveBeenCalled()
    await userEvent.clear(input)
    await userEvent.type(input, email + '{Enter}')
    await expect(await canvas.findByText(error)).toBeInTheDocument()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Повторить отправку' }),
    )
    await expect(args.onSubmit).toHaveBeenNthCalledWith(1, {
      ...guest,
      email,
      message,
    })
    await expect(args.onSubmit).toHaveBeenNthCalledWith(2, {
      ...guest,
      email,
      message,
    })
    await expect(
      await canvas.findByText('Обращение создано'),
    ).toBeInTheDocument()
    await expect(
      canvas.getByText(/Статус обращения и ответ придут по email/),
    ).toBeVisible()
    await expect(canvas.queryByText(/Открыто/)).toBeNull()
  },
}
export const OrderRetry: Story = {
  args: { target: order },
  render: (args) => <Example {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    const message = 'Как узнать статус доставки?'
    await expect(canvas.queryByLabelText('Электронная почта')).toBeNull()
    await userEvent.type(canvas.getByLabelText('Вопрос о заказе'), message)
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await expect(await canvas.findByText(error)).toBeInTheDocument()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Повторить отправку' }),
    )
    await expect(args.onSubmit).toHaveBeenCalledTimes(2)
    await expect(args.onSubmit).toHaveBeenCalledWith({ ...order, message })
    await expect(await canvas.findByText(/Открыто/)).toBeInTheDocument()
    await expect(canvas.getByText(/Ответ придёт по email/)).toBeVisible()
  },
}
export const Answered: Story = {
  args: {
    target: order,
    ticket: {
      ...ticket,
      status: 'resolved',
      reply: 'Посылку передали перевозчику. Трек-номер появился в заказе',
    },
  },
}
