import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { DateTime } from './DateTime'
import { expect } from 'storybook/test'

const meta = {
  title: 'Components/DateTime',
  component: DateTime,
  decorators: [sample],
  args: { value: '2028-01-12T16:30:00Z', timeZone: 'Europe/Moscow' },
} satisfies Meta<typeof DateTime>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/19:30/)).toHaveAttribute(
      'datetime',
      '2028-01-12T16:30:00Z',
    )
  },
}

export const NextDay: Story = {
  args: { timeZone: 'Asia/Vladivostok' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/13 января.*02:30/)).toBeVisible()
  },
}

export const Missing: Story = { args: { value: null } }
