import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'
import { section } from '../utils/examples'
import {
  auction,
  cancelled,
  longTitle,
  withdrawn,
  lots,
  withdrawal,
} from '../utils/fixtures'
import { LotQueue } from '../LotQueue'
import { AuctionCard } from './AuctionCard'

const meta = {
  title: 'Catalog/AuctionCard',
  component: AuctionCard,
  decorators: [section],
  args: { auction },
} satisfies Meta<typeof AuctionCard>

export default meta
type Story = StoryObj<typeof meta>

export const Scheduled: Story = {
  args: { favorite: { isFavorite: false, onChange: fn() } },
  play: async ({ canvas, args, userEvent }) => {
    const link = canvas.getByRole('link')
    await expect(link).toHaveAttribute('href', auction.publicUrl)
    await expect(canvas.getByText(/GMT\+3/)).toHaveAttribute(
      'datetime',
      auction.startsAt,
    )
    const button = canvas.getByRole('button', { name: /Избранное/ })
    await expect(link).not.toContainElement(button)
    await userEvent.click(button)
    await expect(args.favorite?.onChange).toHaveBeenCalledTimes(1)
    await expect(args.favorite?.onChange).toHaveBeenCalledWith(true)
  },
}
export const Live: Story = {
  args: { auction: { ...auction, status: 'live' }, isDetail: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab()
    await userEvent.click(canvas.getByText('Как проходят торги'))
    await expect(canvas.getByText(/Лоты открываются/)).toBeVisible()
  },
}
export const Completed: Story = {
  args: { auction: { ...auction, status: 'completed' } },
}
export const Paused: Story = {
  args: {
    auction: {
      ...auction,
      status: 'paused',
      resumeAt: '2026-12-27T16:30:00.000Z',
    },
  },
}
export const UnknownResume: Story = {
  args: { auction: { ...auction, status: 'paused', resumeAt: null } },
}
export const LongTitle: Story = {
  args: { auction: { ...auction, title: longTitle } },
}
export const Cancelled: Story = {
  args: { auction: cancelled, isDetail: true },
  render: (args) => {
    const states = Object.fromEntries(
      lots.map((item, index) => [
        item.id,
        {
          ...withdrawn,
          lotId: item.id,
          outcome:
            index === lots.length - 1
              ? {
                  ...withdrawal,
                  publicReasonCode: cancelled.publicReasonCode,
                  publicReason: cancelled.publicReason ?? null,
                }
              : withdrawal,
        },
      ]),
    )

    return (
      <>
        <AuctionCard {...args} />
        <h2>Очередь лотов</h2>
        <LotQueue lots={lots} states={states} />
      </>
    )
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Аукцион отменён')).toBeVisible()
    await expect(canvas.getAllByText('Все лоты сняты с торгов.')).toHaveLength(
      2,
    )
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(canvas.queryByRole('timer')).toBeNull()
    await expect(canvas.getAllByRole('link')).toHaveLength(lots.length)
  },
}
export const EnglishFallback: Story = {
  args: {
    auction: { ...cancelled, publicReasonCode: undefined },
    isDetail: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(cancelled.publicReason!)).toHaveAttribute(
      'lang',
      'en',
    )
  },
}
