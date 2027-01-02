import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, waitFor } from 'storybook/test'
import { draft, cities, inventory, nowMs } from '../utils/fixtures'
import { editorSample } from '../utils/sample'
import { AuctionBuilder, type AuctionBuilderProps } from './AuctionBuilder'

const meta = {
  title: 'Editor/AuctionBuilder',
  component: AuctionBuilder,
  decorators: [editorSample],
  args: { draft, cities, inventory, nowMs, onSave: fn(), onPublish: fn() },
} satisfies Meta<typeof AuctionBuilder>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Empty: Story = {
  args: { draft: { ...draft, details: { ...draft.details, listings: [] } } },
  play: async ({ canvas, args, userEvent }) => {
    await expect(
      canvas.getByRole('button', { name: 'Опубликовать' }),
    ).toBeDisabled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Добавить · Портативная консоль' }),
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Убрать · Портативная консоль' }),
    )
    await expect(
      canvas.getByRole('button', { name: 'Сохранить порядок' }),
    ).toBeDisabled()
    await expect(args.onPublish).not.toHaveBeenCalled()
  },
}
export const KeyboardReorder: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const up = canvas.getByRole('button', {
      name: 'Выше · Портативная консоль',
    })

    up.focus()
    await userEvent.keyboard('{Enter}')
    await expect(
      canvas.getByRole('button', { name: 'Ниже · Портативная консоль' }),
    ).toHaveFocus()
    await expect(canvas.getAllByRole('listitem')[0]).toHaveTextContent(
      'Портативная консоль',
    )
    await expect(
      canvas.getByRole('button', { name: 'Опубликовать' }),
    ).toBeDisabled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Сохранить порядок' }),
    )
    const [first, second, third] = draft.details.listings
    await expect(args.onSave).toHaveBeenCalledWith(
      { ...draft.details, listings: [second, first, third] },
      draft.version,
    )
    await expect(args.onSave).toHaveBeenCalledTimes(1)
  },
}
export const MoveToEnd: Story = {
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole('button', { name: 'Ниже · Портативная консоль' }).focus()
    await userEvent.keyboard('{Enter}')
    await expect(
      canvas.getByRole('button', { name: 'Выше · Портативная консоль' }),
    ).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(
      canvas.getByRole('button', { name: 'Выше · Портативная консоль' }),
    ).toHaveFocus()
  },
}

export const ConfirmPublication: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Опубликовать' }))
    await expect(args.onPublish).not.toHaveBeenCalled()
    await expect(canvas.getByRole('dialog')).toHaveTextContent('Шаг ставки')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Условия сверены, опубликовать' }),
    )
    await expect(args.onPublish).toHaveBeenCalledWith(
      { sellerTermsConfirmed: true },
      draft.version,
    )
    await expect(args.onPublish).toHaveBeenCalledTimes(1)
  },
}
export const RevisedTerms: Story = {
  args: {
    inventory: inventory.map((entry, index) =>
      index
        ? entry
        : {
            ...entry,
            listing: {
              ...entry.listing,
              version: entry.listing.version + 1,
              details: { ...entry.listing.details, bidStepMinor: 30000 },
            },
          },
    ),
  },
  play: async ({ canvas, userEvent, args }) => {
    await expect(
      canvas.getByRole('button', { name: 'Опубликовать' }),
    ).toBeDisabled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Проверить изменения' }),
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Принять новую версию' }),
    )
    await expect(
      canvas.getByRole('button', { name: 'Сохранить порядок' }),
    ).toBeEnabled()
    await expect(
      canvas.getByRole('button', { name: 'Опубликовать' }),
    ).toBeDisabled()
    await expect(args.onPublish).not.toHaveBeenCalled()
  },
}
export const PastStart: Story = {
  args: { nowMs: Date.parse(draft.details.startsAt) },
}
export const VersionConflict: Story = { args: { onReloadConflict: fn() } }
export const Saving: Story = { args: { isPending: true } }
export const SaveFailed: Story = {
  args: { error: 'Не удалось сохранить порядок. Повторите попытку' },
}
export const Published: Story = {
  args: { draft: { ...draft, status: 'published', publicAuctionId: draft.id } },
}

function UpdatingTerms(props: AuctionBuilderProps) {
  const [hasUpdate, setUpdate] = useState(false)
  const updated = inventory.map((item, index) => {
    if (index !== 0) {
      return item
    }

    return {
      ...item,
      listing: {
        ...item.listing,
        version: item.listing.version + (hasUpdate ? 2 : 1),
        details: {
          ...item.listing.details,
          startPriceMinor: hasUpdate ? 200000 : 100000,
        },
      },
    }
  })

  return (
    <div
      onFocusCapture={(event) => {
        if (event.target.closest('dialog')) {
          setUpdate(true)
        }
      }}
    >
      <AuctionBuilder {...props} inventory={updated} />
    </div>
  )
}

export const TermsChangedAgain: Story = {
  render: (props) => <UpdatingTerms {...props} />,
  play: async ({ canvas, userEvent, args }) => {
    const review = () =>
      canvas.getByRole('button', { name: 'Проверить изменения' })

    await userEvent.click(review())
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    const save = canvas.getByRole('button', { name: 'Сохранить порядок' })
    await expect(save).toBeDisabled()
    await expect(args.onSave).not.toHaveBeenCalled()
    await userEvent.click(review())
    await expect(canvas.getByRole('dialog')).toHaveTextContent(/2\s*000/)
    await userEvent.click(
      canvas.getByRole('button', { name: 'Принять новую версию' }),
    )
    await userEvent.click(save)
    const [first, ...other] = draft.details.listings

    if (!first) {
      throw new Error('В примере нужна вещь для обновления')
    }

    await expect(args.onSave).toHaveBeenCalledWith(
      {
        ...draft.details,
        listings: [{ ...first, version: first.version + 2 }, ...other],
      },
      draft.version,
    )
  },
}
