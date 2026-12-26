import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { ErrorState } from './ErrorState'
import { expect, fn } from 'storybook/test'

const meta = {
  title: 'Components/ErrorState',
  component: ErrorState,
  decorators: [sample],
  args: {
    title: 'Не удалось загрузить лоты',
    message: 'Проверьте подключение к интернету и попробуйте ещё раз.',
    onRetry: fn(),
  },
} satisfies Meta<typeof ErrorState>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ userEvent, canvas, args }) => {
    const alert = canvas.getByRole('alert')
    const button = canvas.getByRole('button', { name: 'Повторить' })
    await expect(alert).toHaveTextContent(args.title)
    await expect(alert).toHaveTextContent(args.message)
    await expect(alert).not.toContainElement(button)
    await userEvent.tab()
    await expect(button).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(args.onRetry).toHaveBeenCalledTimes(1)
  },
}

export const Retrying: Story = {
  args: { isRetrying: true },
  play: async ({ userEvent, canvas, args }) => {
    const button = canvas.getByRole('button', { name: 'Загружаем' })
    await expect(button).toBeDisabled()
    await expect(button).toHaveAttribute('aria-busy', 'true')
    await userEvent.click(button)
    await expect(args.onRetry).not.toHaveBeenCalled()
  },
}

export const LongText: Story = {
  args: {
    title: 'Не удалось загрузить список лотов предстоящего аукциона',
    message:
      'Проверьте подключение к интернету и попробуйте ещё раз. Если список по-прежнему не открывается, повторите попытку через несколько минут.',
  },
  play: async ({ userEvent, canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Повторить' }))
    await expect(args.onRetry).toHaveBeenCalledTimes(1)
  },
}
