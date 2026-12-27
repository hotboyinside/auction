import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import { Alert } from '../../ui/Alert'
import { auction, lot } from '../utils/fixtures'
import { ShareButton } from './ShareButton'

const meta = {
  title: 'Catalog/ShareButton',
  component: ShareButton,
  decorators: [sample],
  args: { publicUrl: lot.publicUrl, onShare: fn() },
} satisfies Meta<typeof ShareButton>

export default meta
type Story = StoryObj<typeof meta>

export const Lot: Story = {
  play: async ({ userEvent, args, canvas }) => {
    await userEvent.tab()
    await expect(canvas.getByRole('button')).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(args.onShare).toHaveBeenCalledTimes(1)
    await expect(args.onShare).toHaveBeenCalledWith(lot.publicUrl)
  },
}
export const Auction: Story = {
  args: { publicUrl: auction.publicUrl },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button'))
    await expect(args.onShare).toHaveBeenCalledTimes(1)
    await expect(args.onShare).toHaveBeenCalledWith(auction.publicUrl)
  },
}
export const Pending: Story = {
  args: { isPending: true },
  play: async ({ canvas, args, userEvent }) => {
    const button = canvas.getByRole('button')
    await expect(button).toBeDisabled()
    await userEvent.click(button)
    await expect(args.onShare).not.toHaveBeenCalled()
  },
}
export const Error: Story = {
  render: (args) => (
    <>
      <Alert tone="danger">
        Не удалось скопировать ссылку. Попробуйте ещё раз.
      </Alert>
      <ShareButton {...args} />
    </>
  ),
}
