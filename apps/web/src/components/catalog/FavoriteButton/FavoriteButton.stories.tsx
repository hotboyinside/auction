import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'
import { useState } from 'react'
import { sample } from '../../ui/utils/sample'
import { Alert } from '../../ui/Alert'
import { lot } from '../utils/fixtures'
import { FavoriteButton, type FavoriteButtonProps } from './FavoriteButton'

function Example(args: FavoriteButtonProps) {
  const [isFavorite, setFavorite] = useState(args.isFavorite)

  return (
    <>
      <FavoriteButton
        {...args}
        isFavorite={isFavorite}
        onChange={(value) => {
          args.onChange(value)
          setFavorite(value)
        }}
      />
      <small role="status">
        {isFavorite
          ? 'Сохранено на этом устройстве'
          : 'Сохранить на этом устройстве'}
      </small>
    </>
  )
}

const meta = {
  title: 'Catalog/FavoriteButton',
  component: FavoriteButton,
  decorators: [sample],
  args: { title: lot.title, isFavorite: false, onChange: fn() },
} satisfies Meta<typeof FavoriteButton>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: (args) => <Example {...args} />,
  play: async ({ userEvent, canvas, args }) => {
    const button = canvas.getByRole('button')
    await userEvent.tab()
    await expect(button).toHaveFocus()
    await userEvent.keyboard(' ')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(args.onChange).toHaveBeenCalledWith(true)
    await userEvent.click(button)
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await expect(args.onChange).toHaveBeenLastCalledWith(false)
    await expect(args.onChange).toHaveBeenCalledTimes(2)
  },
}
export const Saved: Story = {
  args: { isFavorite: true },
  render: (args) => <Example {...args} />,
}
export const Saving: Story = {
  args: { isPending: true },
  play: async ({ canvas, args, userEvent }) => {
    const button = canvas.getByRole('button')
    await expect(button).toBeDisabled()
    await userEvent.click(button)
    await expect(args.onChange).not.toHaveBeenCalled()
  },
}
export const Error: Story = {
  render: (args) => (
    <>
      <Alert tone="danger">
        Не удалось сохранить лот. Нажмите на сердце ещё раз.
      </Alert>
      <FavoriteButton {...args} />
    </>
  ),
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button'))
    await expect(args.onChange).toHaveBeenCalledTimes(1)
    await expect(args.onChange).toHaveBeenCalledWith(true)
  },
}
