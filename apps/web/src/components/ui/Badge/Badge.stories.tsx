import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Badge } from './Badge'

const meta = {
  title: 'Components/Badge',
  component: Badge,
  decorators: [sample],
  args: { children: 'Ожидает открытия' },
} satisfies Meta<typeof Badge>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Success: Story = {
  args: { tone: 'success', children: 'Оплачено' },
}

export const Warning: Story = {
  args: { tone: 'warning', children: 'Проверяем оплату' },
}

export const Danger: Story = {
  args: { tone: 'danger', children: 'Оплата отклонена' },
}
