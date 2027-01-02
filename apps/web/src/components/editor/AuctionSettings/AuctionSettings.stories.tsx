import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, waitFor } from 'storybook/test'
import { draft } from '../utils/fixtures'
import { editorSample } from '../utils/sample'
import { AuctionSettings } from './AuctionSettings'

const defaults = {
  title: 'Звук на плёнке',
  description: 'Кассетные плееры и портативные магнитофоны 1980-х',
  startsAt: '2027-02-20T16:30',
  timeZone: 'Europe/Moscow',
  rules: {
    initialDurationSeconds: '90',
    extensionWindowSeconds: '20',
    maximumDurationSeconds: '300',
  },
}

const meta = {
  title: 'Editor/AuctionSettings',
  component: AuctionSettings,
  decorators: [editorSample],
  args: {
    defaults,
    timeZones: ['Europe/Moscow', 'Asia/Yekaterinburg', 'Asia/Vladivostok'],
    onSave: fn(),
  },
} satisfies Meta<typeof AuctionSettings>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByText(/19:30/)).toBeVisible()
    await userEvent.selectOptions(
      canvas.getByRole('combobox'),
      'Asia/Vladivostok',
    )
    await expect(canvas.getByText(/21 февраля.*02:30/)).toBeVisible()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Создать черновик' }),
    )
    await expect(args.onSave).toHaveBeenCalledTimes(1)
    await expect(args.onSave).toHaveBeenCalledWith(
      {
        ...defaults,
        timeZone: 'Asia/Vladivostok',
        startsAt: '2027-02-20T16:30:00.000Z',
        rules: {
          initialDurationSeconds: 90,
          extensionWindowSeconds: 20,
          maximumDurationSeconds: 300,
        },
        listings: [],
      },
      null,
    )
  },
}

export const Empty: Story = {
  args: { defaults: { ...defaults, title: '', description: '', startsAt: '' } },
}

export const InvalidDuration: Story = {
  args: {
    defaults: {
      ...defaults,
      rules: { ...defaults.rules, maximumDurationSeconds: '60' },
    },
  },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Создать черновик' }),
    )
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Максимум не может быть меньше начального времени',
    )
    await expect(canvas.getByLabelText('Максимум, сек')).toHaveFocus()
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}

export const Creating: Story = {
  args: { isPending: true },
  play: async ({ canvas, args, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Создаём' })
    await expect(button).toBeDisabled()
    await userEvent.click(button)
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}

export const Retry: Story = {
  args: { error: 'Не удалось сохранить черновик. Попробуйте ещё раз' },
  play: async ({ canvas, userEvent, args }) => {
    await waitFor(() => expect(canvas.getByRole('alert')).toBeVisible())
    await userEvent.click(
      canvas.getByRole('button', { name: 'Создать черновик' }),
    )
    await expect(args.onSave).toHaveBeenCalledTimes(1)
  },
}

export const EditDraft: Story = {
  args: { draft },
  play: async ({ canvas, args, userEvent }) => {
    const title = canvas.getByLabelText('Название')
    await userEvent.clear(title)
    await userEvent.type(title, 'Ретроигры')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Сохранить настройки' }),
    )
    await expect(args.onSave).toHaveBeenCalledWith(
      {
        ...draft.details,
        title: 'Ретроигры',
        startsAt: new Date(draft.details.startsAt).toISOString(),
      },
      draft.version,
    )
  },
}

export const VersionConflict: Story = {
  args: { draft, onReloadConflict: fn() },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить данные' }),
    )
    await expect(args.onReloadConflict).toHaveBeenCalledTimes(1)
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}

export const SavedTimeZone: Story = {
  args: {
    draft: {
      ...draft,
      details: { ...draft.details, timeZone: 'Asia/Irkutsk' },
    },
  },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('combobox')).toHaveValue('Asia/Irkutsk')
    await expect(canvas.getByText(/GMT\+8/)).toBeVisible()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Сохранить настройки' }),
    )
    await expect(args.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ timeZone: 'Asia/Irkutsk' }),
      draft.version,
    )
  },
}
