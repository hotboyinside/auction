import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, waitFor } from 'storybook/test'
import { longTitle } from '../../catalog/utils/fixtures'
import { item, pendingSeller, categories, cities } from '../utils/fixtures'
import { editorSample } from '../utils/sample'
import { ReviewQueue, type ReviewQueueProps } from './ReviewQueue'

const seller = { kind: 'seller', profile: pendingSeller } as const
const listing = { kind: 'listing', ...item } as const

const meta = {
  title: 'Editor/ReviewQueue',
  component: ReviewQueue,
  decorators: [editorSample],
  args: { items: [listing, seller], categories, cities, onReview: fn() },
} satisfies Meta<typeof ReviewQueue>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Sellers: Story = {
  args: { items: [seller] },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Одобрить' }))
    await expect(args.onReview).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))
    await expect(args.onReview).toHaveBeenCalledWith({
      kind: 'seller',
      id: pendingSeller.id,
      version: pendingSeller.version,
      input: { decision: 'approve' },
    })
  },
}
export const Listings: Story = {
  args: { items: [listing] },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Фото 2' }))
    await expect(
      canvas.getByRole('button', { name: 'Фото 2' }),
    ).toHaveAttribute('aria-pressed', 'true')
    const category = categories[1]

    if (!category) {
      throw new Error('В примере нужна вторая категория')
    }

    await userEvent.selectOptions(
      canvas.getByLabelText('Категория'),
      category.id,
    )
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Одобрить' })).toBeEnabled(),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Одобрить' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))
    await expect(args.onReview).toHaveBeenCalledWith({
      kind: 'listing',
      id: item.listing.id,
      version: item.listing.version,
      input: { decision: 'approve', categoryId: category.id },
    })
  },
}
export const RemovedDestination: Story = {
  args: { items: [listing], cities: cities.slice(1) },
  play: async ({ canvas, userEvent, args }) => {
    await expect(
      canvas.getByRole('button', { name: 'Одобрить' }),
    ).toBeDisabled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Вернуть на уточнение' }),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Заполните поле',
    )
    await expect(args.onReview).not.toHaveBeenCalled()
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Причина' }),
      '  Измените доставку  ',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))
    await waitFor(() =>
      expect(args.onReview).toHaveBeenCalledWith({
        kind: 'listing',
        id: item.listing.id,
        version: item.listing.version,
        input: { decision: 'request_changes', reason: 'Измените доставку' },
      }),
    )
    await expect(args.onReview).toHaveBeenCalledTimes(1)
  },
}
export const Denied: Story = {
  args: { state: 'denied' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(pendingSeller.displayName)).toBeNull()
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}
export const Empty: Story = { args: { items: [] } }
export const Loading: Story = { args: { state: 'loading' } }
export const Failed: Story = {
  args: { onRetry: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Повторить' }))
    await expect(args.onRetry).toHaveBeenCalledTimes(1)
  },
}
export const Saving: Story = {
  args: { isPending: true },
  play: async ({ canvas, args }) => {
    await expect(
      canvas.getByRole('button', { name: 'Одобрить' }),
    ).toBeDisabled()
    await expect(args.onReview).not.toHaveBeenCalled()
  },
}
export const UnavailableSeller: Story = {
  args: { items: [{ ...listing, hasSellerAccess: false }] },
}
export const MissingPhoto: Story = {
  args: {
    items: [
      {
        ...listing,
        photoUrls: [],
        listing: {
          ...listing.listing,
          details: {
            ...listing.listing.details,
            title: longTitle,
            startPriceMinor: 9_000_000_000_000_000,
          },
        },
      },
    ],
  },
}

function Reload(props: ReviewQueueProps) {
  const [isFresh, setFresh] = useState(false)

  return (
    <ReviewQueue
      {...props}
      items={isFresh ? [seller] : [listing]}
      onReloadConflict={
        isFresh
          ? undefined
          : () => {
              props.onReloadConflict?.()
              setFresh(true)
            }
      }
    />
  )
}

export const VersionConflict: Story = {
  args: { onReloadConflict: fn() },
  render: (props) => <Reload {...props} />,
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.queryByRole('button', { name: 'Одобрить' })).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить данные' }),
    )
    await expect(
      canvas.getByRole('heading', { name: pendingSeller.displayName }),
    ).toBeVisible()
    await expect(args.onReloadConflict).toHaveBeenCalledTimes(1)
    await expect(args.onReview).not.toHaveBeenCalled()
  },
}

export const PhotoLoadFailed: Story = {
  args: {
    items: [
      {
        ...listing,
        photoUrls: listing.photoUrls.map((url, index) =>
          index === 1 ? 'data:image/png;base64,AA==' : url,
        ),
      },
    ],
  },
  play: async ({ canvas, args, userEvent }) => {
    const retry = await canvas.findByRole('button', {
      name: 'Повторить загрузку фото',
    })

    await expect(
      canvas.getByRole('button', { name: 'Одобрить' }),
    ).toBeDisabled()
    await userEvent.click(retry)
    await waitFor(() =>
      expect(
        canvas.getByText('Не удалось загрузить все фотографии'),
      ).toBeVisible(),
    )
    await expect(
      canvas.getByRole('button', { name: 'Одобрить' }),
    ).toBeDisabled()
    await expect(
      canvas.getByRole('button', { name: 'Вернуть на уточнение' }),
    ).toBeEnabled()
    await expect(args.onReview).not.toHaveBeenCalled()
  },
}
