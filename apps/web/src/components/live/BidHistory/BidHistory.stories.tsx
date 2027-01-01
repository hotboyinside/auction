import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'
import { auction } from '../../catalog/utils/fixtures'
import { sample } from '../../ui/utils/sample'
import { accepted, raised, rejected } from '../utils/fixtures'
import { BidHistory } from './BidHistory'

const meta = {
  title: 'Live/BidHistory',
  component: BidHistory,
  decorators: [sample],
  args: {
    timeZone: auction.timeZone,
    decisions: [
      {
        ...rejected,
        id: '98b2a57f-01ad-4913-aca2-5cbdeed4a18c',
        amountMinor: raised.nextBidMinor,
        decidedAt: '2026-12-27T16:03:09.000Z',
        lotVersion: raised.lotVersion + 1,
      },
      accepted,
    ],
  },
} satisfies Meta<typeof BidHistory>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('listitem')).toHaveLength(2)
    await expect(canvas.getByText('19:03:09')).toBeVisible()
    await expect(canvas.getByText('Принята')).toBeVisible()
    await expect(canvas.getByText('Отклонена')).toBeVisible()
    await expect(canvas.getByText(/Цена изменилась/)).toBeVisible()
  },
}
export const Empty: Story = { args: { decisions: [] } }
export const LargeAmount: Story = {
  args: { decisions: [{ ...accepted, amountMinor: 9_000_000_000_000_000 }] },
}
