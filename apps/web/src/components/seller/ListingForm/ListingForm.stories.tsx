import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, waitFor } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import {
  approved,
  auction,
  categories,
  cities,
  draft,
  photos,
  photoPool,
  profile,
  published,
  withDemoPhoto,
} from '../utils/fixtures'
import { ListingForm, type ListingFormProps } from './ListingForm'

function Example(props: ListingFormProps) {
  const [listing, setListing] = useState(props.listing)
  const [images, setImages] = useState(props.photoEditor.photos)
  const [uploadError, setUploadError] = useState(props.photoEditor.error)
  const [error, setError] = useState(props.error)
  const [hasConflict, setHasConflict] = useState(!!props.onReloadConflict)

  function reload() {
    props.onReloadConflict?.()
    setHasConflict(false)
    setListing(approved)
  }

  return (
    <ListingForm
      {...props}
      listing={listing}
      error={error}
      photoEditor={{
        ...props.photoEditor,
        photos: images,
        error: uploadError,
        onErrorChange: setUploadError,
        onChange: (images) => {
          props.photoEditor.onChange(images)
          setImages(images)
        },
        onUpload: (file) => {
          props.photoEditor.onUpload(file)
          setImages(withDemoPhoto)
        },
      }}
      onReloadConflict={hasConflict ? reload : undefined}
      onSave={(details, version) => {
        props.onSave(details, version)
        setError(undefined)
        const shouldRecheck =
          listing?.status === 'approved' || listing?.status === 'submitted'

        setListing({
          ...draft,
          details,
          version: (version ?? 0) + 1,
          status: shouldRecheck ? 'submitted' : 'draft',
        })
      }}
      onSubmit={(id, version) => {
        props.onSubmit(id, version)

        if (listing) {
          setListing({ ...listing, version: version + 1, status: 'submitted' })
        }
      }}
    />
  )
}

const photoEditor = {
  photos,
  nowMs: Date.parse('2026-12-10T12:00:00Z'),
  onChange: fn(),
  onUpload: fn(),
  onErrorChange: fn(),
}

const meta = {
  title: 'Seller/ListingForm',
  component: ListingForm,
  decorators: [sample],
  args: {
    listing: draft,
    profile,
    categories,
    cities,
    photoEditor,
    lotHref: (id: string) => '#lot-' + id,
    schedule: auction,
    onSave: fn(),
    onSubmit: fn(),
  },
  render: (args) => <Example {...args} />,
} satisfies Meta<typeof ListingForm>

export default meta
type Story = StoryObj<typeof meta>
export const NewListing: Story = {
  args: { listing: null, photoEditor: { ...photoEditor, photos: [] } },
  play: async ({ canvas, args, userEvent }) => {
    const city = canvas.getByLabelText('Город отправки вещи')
    await expect(city).toHaveValue(profile.shippingCityId)
    await userEvent.selectOptions(city, cities[1].id)
    await expect(canvas.getByText(/из нового города/)).toBeInTheDocument()
    await expect(args.profile.shippingCityId).toBe(cities[2].id)
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}
export const Draft: Story = {}
export const NewRouteAfterError: Story = {
  play: async ({ canvas, args, userEvent }) => {
    const save = canvas.getByRole('button', { name: 'Сохранить' })
    const title = canvas.getByLabelText('Название')
    await userEvent.clear(title)
    await userEvent.click(save)
    await expect(title).toHaveAccessibleDescription('Заполните поле')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Добавить направление' }),
    )

    const city = canvas.getAllByLabelText('Город получения').at(-1)!
    const price = canvas.getAllByLabelText('Тариф, ₽').at(-1)!
    const days = canvas.getAllByLabelText('Срок, дней').at(-1)!
    await userEvent.selectOptions(city, cities[0].id)
    await expect(city).toHaveAccessibleDescription('Этот город уже добавлен')
    await expect(price).not.toHaveAttribute('aria-invalid', 'true')
    await expect(days).not.toHaveAttribute('aria-invalid', 'true')
    await userEvent.selectOptions(city, cities[1].id)
    await expect(city).not.toHaveAttribute('aria-invalid', 'true')
    await userEvent.type(canvas.getByLabelText('Стартовая цена, ₽'), '0')
    await expect(price).not.toHaveAttribute('aria-invalid', 'true')
    await expect(days).not.toHaveAttribute('aria-invalid', 'true')
    await userEvent.type(price, 'abc')
    await expect(price).toHaveAccessibleDescription(/Введите рубли/)
    await expect(days).not.toHaveAttribute('aria-invalid', 'true')
    await userEvent.click(save)
    await expect(days).toHaveAccessibleDescription('Укажите целое число дней')
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}
export const SkipInvalidPhoto: Story = {
  play: async ({ canvas, args, userEvent }) => {
    const input = canvas.getByLabelText('Добавить фото')
    const save = canvas.getByRole('button', { name: 'Сохранить' })
    const submit = canvas.getByRole('button', { name: 'Подать на проверку' })
    const fiveMiB = 5 * 1024 * 1024
    await userEvent.upload(
      input,
      new File([new ArrayBuffer(fiveMiB + 1)], 'large.jpg', {
        type: 'image/jpeg',
      }),
    )
    await expect(input).toHaveAccessibleDescription(/до 5 МиБ/)
    await expect(canvas.getByText(/или пропустите файл/)).toBeVisible()
    await expect(save).toBeDisabled()
    await expect(submit).toBeDisabled()
    await expect(args.photoEditor.onUpload).not.toHaveBeenCalled()
    await userEvent.click(submit)
    await expect(args.onSubmit).not.toHaveBeenCalled()

    const skip = canvas.getByRole('button', { name: 'Пропустить файл' })
    skip.focus()
    await userEvent.keyboard('{Enter}')
    await expect(input).toHaveFocus()
    await expect(canvas.queryByText(/или пропустите файл/)).toBeNull()
    await expect(input).toHaveAccessibleDescription(/От 1 до 12/)
    await expect(save).toBeEnabled()
    await expect(submit).toBeEnabled()
    await userEvent.click(submit)
    await expect(args.onSubmit).toHaveBeenCalledWith(draft.id, draft.version)
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}
export const RetryPhoto: Story = {
  args: { photoEditor: { ...photoEditor, error: 'Не удалось загрузить фото' } },
  play: async ({ canvas, args, userEvent }) => {
    const input = canvas.getByLabelText('Добавить фото')
    const save = canvas.getByRole('button', { name: 'Сохранить' })
    const submit = canvas.getByRole('button', { name: 'Подать на проверку' })
    await expect(save).toBeDisabled()
    await expect(submit).toBeDisabled()
    await userEvent.upload(
      input,
      new File(['demo'], 'new.jpg', { type: 'image/jpeg' }),
    )
    await expect(canvas.queryByText('Пропустить файл')).toBeNull()
    await expect(input).toHaveAccessibleDescription(/От 1 до 12/)
    await expect(save).toBeEnabled()
    await expect(submit).toBeDisabled()
    await userEvent.click(save)
    await expect(args.onSave).toHaveBeenCalledWith(
      {
        ...draft.details,
        photoIds: withDemoPhoto(photos).map(({ id }) => id),
      },
      draft.version,
    )
    await expect(
      canvas.getByRole('button', { name: 'Подать на проверку' }),
    ).toHaveFocus()
  },
}
export const DuplicateDestination: Story = {
  play: async ({ canvas, args, userEvent }) => {
    const [first, second] = canvas.getAllByLabelText('Город получения')
    const message = 'Этот город уже добавлен'

    await userEvent.selectOptions(second!, cities[0].id)
    await expect(canvas.queryByText(message)).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'Сохранить' }))
    await expect(second).toHaveAccessibleDescription(message)

    await userEvent.selectOptions(first!, cities[2].id)
    await waitFor(() => expect(canvas.queryByText(message)).toBeNull())
    await expect(second).not.toHaveAttribute('aria-invalid', 'true')
    await expect(first).toHaveFocus()
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}
export const StartPriceCorrection: Story = {
  play: async ({ canvas, args, userEvent }) => {
    const price = canvas.getByLabelText('Стартовая цена, ₽')
    const step = canvas.getByLabelText('Шаг ставки, ₽')
    const rates = canvas.getAllByLabelText('Тариф, ₽')
    const title = canvas.getByLabelText('Название')

    await userEvent.clear(title)
    await userEvent.clear(price)
    await userEvent.type(price, '90071992547409,91')
    await userEvent.click(canvas.getByRole('button', { name: 'Сохранить' }))
    await expect(step).toHaveAccessibleDescription(
      'Уменьшите стартовую цену или шаг',
    )

    for (const rate of rates) {
      await expect(rate).toHaveAccessibleDescription(
        'Уменьшите стартовую цену или тариф',
      )
    }

    await userEvent.clear(price)
    await userEvent.type(price, '3000')
    await waitFor(() =>
      expect(canvas.queryAllByText(/Уменьшите стартовую цену/)).toHaveLength(0),
    )
    await expect(title).toHaveAccessibleDescription('Заполните поле')
    await expect(price).toHaveFocus()
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}
const expiredPhotos = photos.map((photo) => ({
  ...photo,
  expiresAt: '2026-12-10T12:00:00Z',
}))

export const AttachedPhotos: Story = {
  args: { photoEditor: { ...photoEditor, photos: expiredPhotos } },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.queryByText(/Срок загрузки истёк/)).toBeNull()
    await expect(
      canvas.getByRole('button', { name: 'Сохранить' }),
    ).toBeEnabled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Подать на проверку' }),
    )
    await expect(args.onSubmit).toHaveBeenCalledWith(draft.id, draft.version)
  },
}
export const ExpiredNewPhoto: Story = {
  args: {
    photoEditor: {
      ...photoEditor,
      photos: [
        ...expiredPhotos,
        { ...photoPool[photos.length]!, expiresAt: '2026-12-10T12:00:00Z' },
      ],
    },
  },
  play: async ({ canvas, args, userEvent }) => {
    await waitFor(() =>
      expect(canvas.getByText(/Срок загрузки истёк/)).toBeVisible(),
    )
    const save = canvas.getByRole('button', { name: 'Сохранить' })
    await expect(save).toBeDisabled()
    await expect(
      canvas.getByRole('button', { name: 'Подать на проверку' }),
    ).toBeDisabled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Удалить фото 4' }),
    )
    await expect(canvas.queryByText(/Срок загрузки истёк/)).toBeNull()
    await userEvent.click(save)
    await expect(args.onSave).toHaveBeenCalledWith(draft.details, draft.version)
  },
}
export const ChangesRequested: Story = {
  args: {
    listing: {
      ...draft,
      status: 'changes_requested',
      reviewComment: 'Уточните состояние корпуса',
    },
  },
  play: async ({ canvas, args, userEvent }) => {
    const condition = 'На крышке есть царапина'
    const input = canvas.getByLabelText('Состояние и дефекты')
    await userEvent.clear(input)
    await userEvent.type(input, condition)
    await expect(
      canvas.getByRole('button', { name: 'Подать на проверку' }),
    ).toBeDisabled()
    await userEvent.click(canvas.getByRole('button', { name: 'Сохранить' }))
    await expect(args.onSave).toHaveBeenCalledWith(
      { ...draft.details, condition },
      draft.version,
    )
    await expect(args.onSubmit).not.toHaveBeenCalled()
    await expect(
      canvas.getByRole('button', { name: 'Подать на проверку' }),
    ).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(args.onSubmit).toHaveBeenCalledTimes(1)
    await expect(args.onSubmit).toHaveBeenCalledWith(
      draft.id,
      draft.version + 1,
    )
    await expect(await canvas.findByText('На проверке')).toBeVisible()
    await expect(
      canvas.getByRole('button', { name: 'Изменить доставку' }),
    ).toHaveFocus()
  },
}
export const Approved: Story = { args: { listing: approved } }
export const Submitted: Story = {
  args: { listing: { ...approved, status: 'submitted' } },
}
export const ReorderRoutes: Story = {
  args: { listing: approved },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Изменить доставку' }),
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Переместить направление 2 выше' }),
    )
    const movedCity = canvas.getAllByLabelText('Город получения')[0]
    await expect(movedCity).toHaveValue(cities[2].id)
    await expect(movedCity).toHaveFocus()
    const save = canvas.getByRole('button', {
      name: 'Сохранить и отправить на проверку',
    })

    await expect(save).toBeDisabled()
    await userEvent.click(save)
    await expect(args.onSave).not.toHaveBeenCalled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const RemoveRoute: Story = {
  play: async ({ canvas, userEvent }) => {
    const remove = canvas.getByRole('button', { name: 'Удалить направление 2' })
    remove.focus()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByLabelText('Город получения')).toHaveFocus()
    await expect(canvas.getByLabelText('Город получения')).toHaveValue(
      cities[0].id,
    )
  },
}
export const DeliveryReview: Story = {
  args: { listing: approved },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByText(/До нового одобрения/)).toBeInTheDocument()
    await expect(canvas.queryByLabelText('Название')).toBeNull()
    await expect(canvas.queryByLabelText('Добавить фото')).toBeNull()
    const city = canvas.getByLabelText('Город отправки вещи')
    await expect(city).toHaveValue(approved.details.shippingCityId)
    await userEvent.selectOptions(city, cities[0].id)
    await userEvent.click(
      canvas.getByRole('button', { name: 'Сохранить и отправить на проверку' }),
    )
    await expect(args.onSave).toHaveBeenCalledTimes(1)
    await expect(args.onSave).toHaveBeenCalledWith(
      { ...approved.details, shippingCityId: cities[0].id },
      approved.version,
    )
    await expect(args.onSubmit).not.toHaveBeenCalled()
    await expect(await canvas.findByText('На проверке')).toBeVisible()
    await expect(
      canvas.getByRole('button', { name: 'Изменить доставку' }),
    ).toHaveFocus()
  },
}
export const Published: Story = {
  args: { listing: published },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(canvas.queryByRole('textbox')).toBeNull()
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}
export const VersionConflict: Story = {
  args: { onReloadConflict: fn() },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить заявку' }),
    )
    await expect(args.onReloadConflict).toHaveBeenCalledTimes(1)
    await expect(canvas.getByText('Одобрено')).toBeVisible()
    await expect(args.onSave).not.toHaveBeenCalled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const ProfileReview: Story = {
  args: { profile: { ...profile, status: 'pending_review' } },
}
export const Saving: Story = {
  args: { pending: 'save' },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.dblClick(canvas.getByRole('button', { name: 'Сохраняем' }))
    await userEvent.click(
      canvas.getByRole('button', { name: 'Подать на проверку' }),
    )
    await expect(args.onSave).not.toHaveBeenCalled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const Retry: Story = {
  args: { error: 'Не удалось сохранить черновик. Повторите сохранение' },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Сохранить' }))
    await expect(args.onSave).toHaveBeenCalledWith(draft.details, draft.version)
    await expect(canvas.queryByRole('alert')).toBeNull()
  },
}
