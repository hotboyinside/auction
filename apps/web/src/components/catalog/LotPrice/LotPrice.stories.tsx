import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import {
  lot,
  active,
  sold,
  unsold,
  withdrawn,
  withdrawal,
  cancelled,
} from '../utils/fixtures'
import { LotPrice } from './LotPrice'

const meta = {
  title: 'Catalog/LotPrice',
  component: LotPrice,
  decorators: [sample],
  args: {
    startPriceMinor: lot.startPriceMinor,
    bidStepMinor: lot.bidStepMinor,
    live: lot.live,
  },
} satisfies Meta<typeof LotPrice>

export default meta
type Story = StoryObj<typeof meta>

export const Scheduled: Story = {}
export const Open: Story = { args: { live: active } }
export const Suspended: Story = {
  args: { live: { ...active, status: 'suspended', nextBidMinor: null } },
}
export const Sold: Story = {
  args: { live: sold },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Итоговая цена')).toBeVisible()
    await expect(canvas.getByText('4 200 ₽')).toBeVisible()
  },
}
export const Unsold: Story = {
  args: { live: unsold },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Ставок не было.')).toBeVisible()
    await expect(canvas.queryByText('Итоговая цена')).toBeNull()
  },
}
export const Withdrawn: Story = {
  args: { live: withdrawn },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Лот снят с торгов.')).toBeVisible()
    await expect(canvas.queryByText(withdrawal.publicReason)).toBeNull()
  },
}
export const LastWithdrawn: Story = {
  args: {
    live: {
      ...withdrawn,
      outcome: {
        ...withdrawal,
        publicReasonCode: cancelled.publicReasonCode,
        publicReason: cancelled.publicReason ?? null,
      },
    },
  },
}
export const EnglishFallback: Story = {
  args: {
    live: {
      ...withdrawn,
      outcome: { ...withdrawal, publicReasonCode: undefined },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(withdrawal.publicReason)).toHaveAttribute(
      'lang',
      'en',
    )
  },
}
export const LargeAmounts: Story = {
  args: { startPriceMinor: 9_007_199_254_720_990, bidStepMinor: 20_001 },
}
