import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import styles from './Button.module.scss'
import { Button } from './Button'
import { expect, fn } from 'storybook/test'

const meta = {
  title: 'Components/Button',
  component: Button,
  decorators: [sample],
  args: {
    children: 'Подтвердить участие',
    onClick: fn(),
  },
} satisfies Meta<typeof Button>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button'))
    await expect(args.onClick).toHaveBeenCalledTimes(1)
  },
}

export const Secondary: Story = {
  args: { variant: 'secondary', children: 'Вернуться к лоту' },
}

export const Focus: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab()
    await expect(canvas.getByRole('button')).toHaveFocus()
  },
}

export const Hover: Story = {
  // Синтетическое событие не включает CSS :hover в браузере.
  args: { className: styles.hover },
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button')
    const hoverColor = getComputedStyle(button)
      .getPropertyValue('--color-action-primary-hover')
      .trim()

    await expect(button).toHaveStyle({ backgroundColor: hoverColor })
  },
}

const checkBlocked: Story['play'] = async ({ canvas, args, userEvent }) => {
  const button = canvas.getByRole('button')
  await expect(button).toBeDisabled()
  await userEvent.click(button)
  await expect(args.onClick).not.toHaveBeenCalled()
}

export const Loading: Story = {
  args: { isLoading: true },
  play: async (context) => {
    const button = context.canvas.getByRole('button', { name: 'Отправляем' })
    await expect(button).toHaveAttribute('aria-busy', 'true')
    await checkBlocked(context)
  },
}

export const Disabled: Story = {
  args: { disabled: true },
  render: (args) => (
    <>
      <Button {...args} aria-describedby="reason" />
      <small id="reason">Сначала выберите пункт выдачи.</small>
    </>
  ),
  play: checkBlocked,
}

export const LongLabel: Story = {
  args: {
    children: 'Подтвердить условия получения и перейти к следующему лоту',
  },
}
