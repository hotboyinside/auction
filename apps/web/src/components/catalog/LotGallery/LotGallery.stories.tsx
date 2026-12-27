import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fireEvent } from 'storybook/test'
import { card } from '../utils/examples'
import { lot, photos } from '../utils/fixtures'
import { LotGallery } from './LotGallery'

const meta = {
  title: 'Catalog/LotGallery',
  component: LotGallery,
  decorators: [card],
  args: { title: lot.title, photoUrls: lot.photoUrls },
} satisfies Meta<typeof LotGallery>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const SwitchPhoto: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab()
    await userEvent.tab()
    const second = canvas.getByRole('button', { name: 'Фото 2' })
    await expect(second).toHaveFocus()
    await userEvent.keyboard(' ')
    await expect(second).toHaveAttribute('aria-pressed', 'true')
    await expect(canvas.getByRole('img')).toHaveAttribute('src', photos.display)
    await userEvent.click(canvas.getByRole('button', { name: 'Фото 3' }))
    await expect(canvas.getByRole('status')).toHaveTextContent('Фото 3 из 3')
    await expect(canvas.getByRole('img')).toHaveAttribute(
      'src',
      photos.cartridge,
    )
  },
}
export const RetryOnReselect: Story = {
  play: async ({ canvas, userEvent }) => {
    await fireEvent.error(canvas.getByRole('img'))
    await expect(await canvas.findByText('Нет фото')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Фото 2' }))
    await expect(canvas.getByRole('img')).toHaveAttribute('src', photos.display)
    await userEvent.click(canvas.getByRole('button', { name: 'Фото 1' }))
    await expect(canvas.getByRole('img')).toHaveAttribute('src', photos.console)
  },
}
export const Single: Story = {
  args: { photoUrls: [photos.console] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}
export const Empty: Story = {
  args: { photoUrls: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Нет фото')).toBeVisible()
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(canvas.queryByRole('img')).toBeNull()
  },
}
