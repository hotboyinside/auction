import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fireEvent, waitFor } from 'storybook/test'
import { card } from '../utils/examples'
import { photos } from '../utils/fixtures'
import { LotPhoto } from './LotPhoto'

const meta = {
  title: 'Catalog/LotPhoto',
  component: LotPhoto,
  decorators: [card],
  args: { src: photos.console, alt: 'Консоль в прозрачном корпусе и картридж' },
} satisfies Meta<typeof LotPhoto>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Missing: Story = {
  args: { src: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Нет фото')).toBeVisible()
    await expect(canvas.queryByRole('img')).toBeNull()
  },
}
export const Broken: Story = {
  args: { src: 'data:image/png;base64,AAAA' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Нет фото')).toBeVisible()
  },
}
export const RetryWhenOnline: Story = {
  play: async ({ canvas }) => {
    const image = canvas.getByRole('img')
    await fireEvent.error(image)
    await expect(await canvas.findByText('Нет фото')).toBeVisible()

    window.dispatchEvent(new Event('online'))
    const retry = await canvas.findByRole<HTMLImageElement>('img')
    await expect(retry).not.toBe(image)
    await expect(retry).toHaveAttribute('src', photos.console)
    await waitFor(() => expect(retry.naturalWidth).toBeGreaterThan(0))
  },
}
