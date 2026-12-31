import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import { email, now } from '../utils/fixtures'
import { EmailForm } from './EmailForm'

const meta = {
  title: 'Participation/EmailForm',
  component: EmailForm,
  decorators: [sample],
  args: { nowMs: now, onRequestCode: fn() },
} satisfies Meta<typeof EmailForm>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const SendLimited: Story = {
  args: { initialEmail: email, sendRetryAtMs: now + 30_000 },
  play: async ({ canvas, userEvent, args }) => {
    await expect(
      canvas.getByRole('button', { name: 'Получить код через 30 с' }),
    ).toBeDisabled()
    await userEvent.type(canvas.getByRole('textbox'), '{Enter}')
    await expect(args.onRequestCode).not.toHaveBeenCalled()
  },
}
export const ExtendedAddress: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const address = 'anna&ivan@example.xn--p1ai'
    await userEvent.type(canvas.getByRole('textbox'), address + '{Enter}')
    await expect(args.onRequestCode).toHaveBeenCalledWith({ email: address })
  },
}
export const Invalid: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const field = canvas.getByRole('textbox')
    const description = 'Отправим на вашу почту одноразовый код для входа'
    await expect(field).toHaveAccessibleDescription(description)
    await userEvent.type(field, 'vera{Enter}')
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Введите email в формате',
    )
    await expect(canvas.getByText(description)).toBeVisible()
    await expect(field).toHaveAccessibleDescription(
      description + ' Введите email в формате name@example.com',
    )
    await expect(args.onRequestCode).not.toHaveBeenCalled()
  },
}
export const Loading: Story = {
  args: { initialEmail: email, isPending: true },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('textbox')).toBeDisabled()
    await userEvent.click(canvas.getByRole('button'))
    await expect(args.onRequestCode).not.toHaveBeenCalled()
  },
}
export const Retry: Story = {
  args: {
    initialEmail: email,
    error: 'Не удалось отправить письмо. Попробуйте ещё раз.',
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button'))
    await expect(args.onRequestCode).toHaveBeenCalledTimes(1)
    await expect(args.onRequestCode).toHaveBeenCalledWith({ email })
  },
}
