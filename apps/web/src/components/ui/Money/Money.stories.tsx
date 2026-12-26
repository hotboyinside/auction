import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Money } from './Money'
import { expect } from 'storybook/test'

const meta = {
  title: 'Components/Money',
  component: Money,
  decorators: [sample],
  args: { amountMinor: 1250000 },
} satisfies Meta<typeof Money>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Kopecks: Story = {
  args: { amountMinor: 1250005 },
  play: async ({ canvas }) => {
    const price = canvas.getByText('12 500,05 ₽')
    await expect(price).toBeVisible()
    await expect(price).toHaveStyle({ fontWeight: '700' })
  },
}

export const Zero: Story = { args: { amountMinor: 0 } }

export const FreeDelivery: Story = {
  args: { amountMinor: 0, zeroLabel: 'Бесплатно' },
}

export const Missing: Story = { args: { amountMinor: null } }

export const Large: Story = {
  args: { amountMinor: 9007199254740990 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('90 071 992 547 409,90 ₽')).toBeVisible()
  },
}

export const Maximum: Story = {
  args: { amountMinor: Number.MAX_SAFE_INTEGER },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('90 071 992 547 409,91 ₽')).toBeVisible()
  },
}
