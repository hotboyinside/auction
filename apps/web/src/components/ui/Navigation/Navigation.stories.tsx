import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Navigation } from './Navigation'
import { expect } from 'storybook/test'

const meta = {
  title: 'Components/Navigation',
  component: Navigation,
  decorators: [sample],
  args: {
    label: 'Основные разделы',
    currentHref: '#auctions',
    items: [
      { href: '#auctions', label: 'Аукционы' },
      { href: '#favourites', label: 'Избранное' },
      { href: '#orders', label: 'Заказы' },
    ],
  },
} satisfies Meta<typeof Navigation>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(
      canvas.getByRole('link', { current: 'page' }),
    ).toHaveTextContent('Аукционы')
    await userEvent.tab()
    await expect(canvas.getByRole('link', { name: 'Аукционы' })).toHaveFocus()
  },
}

export const Seller: Story = {
  args: {
    currentHref: '#items',
    items: [
      { href: '#items', label: 'Мои вещи' },
      { href: '#sales', label: 'Продажи' },
      { href: '#profile', label: 'Профиль продавца' },
    ],
  },
}
