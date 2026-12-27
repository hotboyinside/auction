import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'
import { card } from '../utils/examples'
import {
  consoleLot,
  longTitle,
  active,
  scheduled,
  sold,
  unsold,
  withdrawn,
  withdrawal,
} from '../utils/fixtures'
import { LotCard } from './LotCard'

const meta = {
  title: 'Catalog/LotCard',
  component: LotCard,
  decorators: [card],
  args: { lot: consoleLot },
} satisfies Meta<typeof LotCard>

export default meta
type Story = StoryObj<typeof meta>

export const Scheduled: Story = {}
export const Active: Story = {
  args: { live: active, favorite: { isFavorite: false, onChange: fn() } },
  play: async ({ canvas, userEvent, args }) => {
    const link = canvas.getByRole('link')
    await expect(link).toHaveAttribute('href', consoleLot.publicUrl)
    await expect(link).toHaveTextContent('Текущая ставка')
    await expect(link).not.toContainElement(canvas.getByRole('button'))
    await userEvent.tab()
    await expect(link).toHaveFocus()
    await userEvent.tab()
    await userEvent.keyboard(' ')
    await expect(args.favorite?.onChange).toHaveBeenCalledWith(true)
    await expect(args.favorite?.onChange).toHaveBeenCalledTimes(1)
  },
}
export const Sold: Story = {
  args: { lot: { ...consoleLot, status: 'open' }, live: sold },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Продан')).toBeVisible()
    await expect(canvas.getByRole('link')).toHaveTextContent('Итоговая цена')
    await expect(canvas.getByText('4 200 ₽')).toBeVisible()
  },
}
export const SoldWithStaleSnapshot: Story = {
  args: { lot: { ...consoleLot, status: 'sold' }, live: active },
  play: async ({ canvas }) => {
    const link = canvas.getByRole('link')
    await expect(link).toHaveTextContent('Продан')
    await expect(link).toHaveTextContent('Стартовая цена')
    await expect(link).not.toHaveTextContent('Текущая ставка')
    await expect(canvas.queryByText('4 200 ₽')).toBeNull()
  },
}
export const ConfirmedSale: Story = {
  args: { lot: { ...consoleLot, status: 'sold' }, live: sold },
  play: Sold.play,
}
export const Unsold: Story = { args: { live: unsold } }
export const UnsoldWithConflictingOutcome: Story = {
  args: { lot: { ...consoleLot, status: 'unsold' }, live: sold },
  play: async ({ canvas }) => {
    const link = canvas.getByRole('link')
    await expect(link).toHaveTextContent('Не продан')
    await expect(link).not.toHaveTextContent('Итоговая цена')
  },
}
export const CancelledWithStaleSnapshot: Story = {
  args: { lot: { ...consoleLot, status: 'cancelled' }, live: scheduled },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Отменён')).toBeVisible()
    await expect(canvas.queryByText('В очереди')).toBeNull()
  },
}
export const Withdrawn: Story = { args: { live: withdrawn } }
export const EnglishFallback: Story = {
  args: {
    live: {
      ...withdrawn,
      outcome: { ...withdrawal, publicReasonCode: undefined },
    },
  },
}
export const MissingPhoto: Story = {
  args: { lot: { ...consoleLot, thumbnailUrl: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Нет фото')).toBeVisible()
    await expect(canvas.getByRole('link').querySelector('img')).toBeNull()
  },
}
export const LongTitle: Story = {
  args: {
    lot: {
      ...consoleLot,
      title: longTitle,
      startPriceMinor: 9_000_000_012_345_678,
    },
  },
}
