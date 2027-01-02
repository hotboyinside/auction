import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import { photoPool, photos, withDemoPhoto } from '../utils/fixtures'
import { ListingPhotos, type ListingPhotosProps } from './ListingPhotos'

function Example(props: ListingPhotosProps) {
  const [images, setImages] = useState(props.photos)
  const [error, setError] = useState(props.error)

  return (
    <ListingPhotos
      {...props}
      photos={images}
      error={error}
      onErrorChange={setError}
      onChange={(next) => {
        props.onChange(next)
        setImages(next)
      }}
      onUpload={(file) => {
        props.onUpload(file)
        setImages(withDemoPhoto)
      }}
    />
  )
}

const rejected = [
  { id: 'fbed96a7-71a7-43ef-978f-dc52dabbfcf9', status: 'rejected', src: null },
] as const

const meta = {
  title: 'Seller/ListingPhotos',
  component: ListingPhotos,
  decorators: [sample],
  args: {
    photos,
    nowMs: Date.parse('2026-12-10T12:00:00Z'),
    onChange: fn(),
    onErrorChange: fn(),
    onUpload: fn(),
  },
  render: (args) => <Example {...args} />,
} satisfies Meta<typeof ListingPhotos>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}
export const Empty: Story = { args: { photos: [] } }
export const Rejected: Story = { args: { photos: rejected } }
export const Uploading: Story = {
  args: { isUploading: true },
  play: async ({ canvas, args, userEvent }) => {
    const input = canvas.getByLabelText('Добавить фото')
    await expect(input).toBeDisabled()
    await userEvent.upload(
      input,
      new File(['sample'], 'file.png', { type: 'image/png' }),
    )
    await expect(args.onUpload).not.toHaveBeenCalled()
  },
}
export const Processing: Story = {
  args: { photos: [{ ...rejected[0], status: 'processing' }] },
}
export const Expired: Story = {
  args: {
    photos: [
      { ...rejected[0], status: 'ready', expiresAt: '2026-12-10T12:00:00Z' },
    ],
  },
}
export const CorrectPhoto: Story = {
  args: { photos: rejected },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.tab()
    await userEvent.tab()
    await expect(
      canvas.getByRole('button', { name: 'Удалить фото 1' }),
    ).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(args.onChange).toHaveBeenCalledWith([])
    const input = canvas.getByLabelText('Добавить фото')
    await expect(input).toHaveFocus()
    await userEvent.upload(
      input,
      new File([], 'empty.jpg', { type: 'image/jpeg' }),
    )
    await expect(input).toHaveAccessibleDescription(/непустой JPEG/)
    await expect(args.onUpload).not.toHaveBeenCalled()
    const file = new File(['demo'], 'photo.jpg', { type: 'image/jpeg' })
    await userEvent.upload(input, file)
    await expect(input).toHaveAccessibleDescription(/От 1 до 12/)
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(canvas.getByText('Обложка')).toBeVisible()
    await expect(args.onUpload).toHaveBeenCalledTimes(1)
    await expect(args.onUpload).toHaveBeenCalledWith(file)
  },
}
export const FileSizeBoundary: Story = {
  play: async ({ canvas, args, userEvent }) => {
    const input = canvas.getByLabelText('Добавить фото')
    const fiveMiB = 5 * 1024 * 1024
    const makeFile = (size: number) =>
      new File([new ArrayBuffer(size)], 'photo.jpg', { type: 'image/jpeg' })

    await userEvent.upload(input, makeFile(fiveMiB + 1))
    await expect(input).toHaveAccessibleDescription(/до 5 МиБ/)
    await expect(args.onUpload).not.toHaveBeenCalled()

    const file = makeFile(fiveMiB)
    await userEvent.upload(input, file)
    await expect(args.onUpload).toHaveBeenCalledTimes(1)
    await expect(args.onUpload).toHaveBeenCalledWith(file)
    await expect(input).toHaveAccessibleDescription(
      /до 5 МиБ и 16 млн пикселей/,
    )
  },
}

export const Full: Story = {
  args: { photos: photoPool },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText('Добавить фото')
    await expect(input).toBeDisabled()
    const remove = canvas.getByRole('button', { name: 'Удалить фото 12' })
    remove.focus()
    await userEvent.keyboard('{Enter}')
    await expect(input).toBeEnabled()
    await expect(input).toHaveFocus()
  },
}
export const Reorder: Story = {
  play: async ({ canvas, args, userEvent }) => {
    const move = canvas.getByRole('button', { name: 'Переместить фото 2 выше' })
    move.focus()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByText('Обложка')).toHaveFocus()
    await expect(args.onChange).toHaveBeenCalledTimes(1)
    await expect(args.onChange).toHaveBeenCalledWith([
      photos[1],
      photos[0],
      photos[2],
    ])
    await expect(canvas.getByAltText('Фото 1')).toHaveAttribute(
      'src',
      photos[1]?.src,
    )
  },
}
