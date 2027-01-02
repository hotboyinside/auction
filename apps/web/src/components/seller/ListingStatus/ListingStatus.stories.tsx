import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'
import { longTitle } from '../../catalog/utils/fixtures'
import { sample } from '../../ui/utils/sample'
import {
  draft,
  approved,
  published,
  categories,
  cities,
  photos,
  auction,
} from '../utils/fixtures'
import { ListingStatus } from './ListingStatus'

const meta = {
  title: 'Seller/ListingStatus',
  component: ListingStatus,
  decorators: [sample],
  args: {
    listing: draft,
    categories,
    cities,
    photo: photos[0]?.src ?? null,
    schedule: auction,
    lotHref: fn((id: string) => '#lot-' + id),
  },
} satisfies Meta<typeof ListingStatus>

export default meta
type Story = StoryObj<typeof meta>
export const Draft: Story = {}
export const Submitted: Story = {
  args: { listing: { ...draft, status: 'submitted' } },
}
export const ChangesRequested: Story = {
  args: {
    listing: {
      ...draft,
      status: 'changes_requested',
      reviewComment: 'Покажите на фото царапину на экране',
    },
  },
}
export const Rejected: Story = {
  args: {
    listing: {
      ...draft,
      status: 'rejected',
      reviewComment:
        'Устройство не работает. Для этой подборки нужны исправные консоли',
    },
  },
}
export const Approved: Story = { args: { listing: approved } }
export const WaitingForPublication: Story = {
  args: { listing: { ...published, publicLotId: null } },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByRole('link')).toBeNull()
    await expect(args.lotHref).not.toHaveBeenCalled()
  },
}
export const Published: Story = {
  args: { listing: published },
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab()
    const link = canvas.getByRole('link')
    await expect(link).toHaveFocus()
    await expect(link).toHaveAttribute('href', '#lot-' + published.publicLotId)
    await expect(
      canvas.getByText(/условия доставки зафиксированы/),
    ).toBeInTheDocument()
  },
}
export const MissingPhoto: Story = {
  args: {
    photo: null,
    listing: {
      ...approved,
      details: {
        ...approved.details,
        title: longTitle,
        startPriceMinor: Number.MAX_SAFE_INTEGER - 35000,
      },
    },
  },
}
