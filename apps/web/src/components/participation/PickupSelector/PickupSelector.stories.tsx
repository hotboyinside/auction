import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, waitFor, within } from 'storybook/test'
import { Button } from '../../ui/Button'
import { sample } from '../../ui/utils/sample'
import { cities, details, options, otherOptions } from '../utils/fixtures'
import { PickupSelector, type PickupSelectorProps } from './PickupSelector'
import styles from './examples.module.scss'

function Example(props: PickupSelectorProps) {
  const [isOpen, setOpen] = useState(true)

  function close() {
    setOpen(false)
    props.onClose()
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>Выбрать пункт выдачи</Button>
      {isOpen && <PickupSelector {...props} onClose={close} />}
    </>
  )
}

const meta = {
  title: 'Participation/PickupSelector',
  component: PickupSelector,
  decorators: [sample],
  args: {
    city: cities[0],
    options,
    details,
    onChangeCity: fn(),
    onConfirm: fn(),
    onRetry: fn(),
    onClose: fn(),
  },
  render: (args) => <Example {...args} />,
} satisfies Meta<typeof PickupSelector>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Selected: Story = { args: { initialPointId: options[1].point.id } }
export const FilterSelection: Story = {
  args: Selected.args,
  play: async ({ canvas, args, userEvent }) => {
    const dialog = within(await canvas.findByRole('dialog'))
    const list = dialog.queryByRole('button', { name: 'Списком' })

    if (list) {
      await userEvent.click(list)
    }

    const search = dialog.getByRole('searchbox')
    const confirm = { name: 'Выбрать этот пункт' }
    await userEvent.type(search, 'Ленина')
    await expect(dialog.queryByText(/Почтовая/)).toBeNull()
    await expect(dialog.queryByRole('button', confirm)).toBeNull()
    await userEvent.type(search, '12345')
    await waitFor(() =>
      expect(dialog.getByText(/Пункты не найдены/)).toBeVisible(),
    )
    await expect(dialog.queryByRole('button', confirm)).toBeNull()
    await userEvent.clear(search)
    await expect(args.onConfirm).not.toHaveBeenCalled()
    await userEvent.click(dialog.getByRole('button', confirm))
    await expect(args.onConfirm).toHaveBeenCalledWith({
      pickupPointId: options[1].point.id,
    })
  },
}
export const MapToList: Story = {
  decorators: [
    (Story) => (
      <div className={styles.phone}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas, args, userEvent }) => {
    const dialog = within(await canvas.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: /Пункт 2,/ }))
    await expect(
      dialog.getByRole('button', { name: /Пункт 2,/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(dialog.getByRole('button', { name: 'Списком' }))
    await expect(
      dialog.getByRole('button', { name: /Почтовая/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(args.onConfirm).not.toHaveBeenCalled()
    await userEvent.click(
      dialog.getByRole('button', { name: 'Выбрать этот пункт' }),
    )
    await expect(args.onConfirm).toHaveBeenCalledTimes(1)
    await expect(args.onConfirm).toHaveBeenCalledWith({
      pickupPointId: options[1].point.id,
    })
  },
}
export const MapError: Story = {
  args: { hasMapError: true, initialPointId: options[0].point.id },
  play: async ({ canvas, args, userEvent }) => {
    const dialog = within(await canvas.findByRole('dialog'))
    await expect(
      dialog.getByRole('button', { name: /Ленина/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    await userEvent.type(dialog.getByRole('searchbox'), 'почт')
    await userEvent.tab()
    await expect(dialog.getByRole('button', { name: /Почтовая/ })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(
      dialog.getByRole('button', { name: /Почтовая/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(args.onConfirm).not.toHaveBeenCalled()
    await userEvent.click(
      dialog.getByRole('button', { name: 'Выбрать этот пункт' }),
    )
    await expect(args.onConfirm).toHaveBeenCalledWith({
      pickupPointId: options[1].point.id,
    })
  },
}
export const NoRoute: Story = {
  args: { options: [], city: cities[2] },
  play: async ({ canvas, args, userEvent }) => {
    const dialog = within(await canvas.findByRole('dialog'))
    await expect(
      dialog.queryByRole('button', { name: 'Выбрать этот пункт' }),
    ).toBeNull()
    await userEvent.click(
      dialog.getByRole('button', { name: /Изменить город/ }),
    )
    await expect(args.onChangeCity).toHaveBeenCalledTimes(1)
    await expect(args.onConfirm).not.toHaveBeenCalled()
  },
}
export const CityChanged: Story = {
  args: {
    city: cities[1],
    options: [...options, ...otherOptions],
    initialPointId: options[0].point.id,
  },
  play: async ({ canvas }) => {
    const dialog = within(await canvas.findByRole('dialog'))
    await expect(dialog.queryByRole('button', { name: /Ленина/ })).toBeNull()
    await expect(
      dialog.queryByRole('button', { name: 'Выбрать этот пункт' }),
    ).toBeNull()
  },
}
export const Loading: Story = { args: { state: 'loading' } }
export const Error: Story = {
  args: { state: 'error' },
  play: async ({ canvas, args, userEvent }) => {
    const dialog = within(await canvas.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Повторить' }))
    await expect(args.onRetry).toHaveBeenCalledTimes(1)
    await expect(args.onConfirm).not.toHaveBeenCalled()
  },
}
export const Quoting: Story = {
  args: { initialPointId: options[1].point.id, isQuoting: true },
  play: async ({ canvas, args, userEvent }) => {
    const dialog = within(await canvas.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Уточняем цену' }))
    await expect(args.onConfirm).not.toHaveBeenCalled()
  },
}
export const QuoteError: Story = {
  args: {
    initialPointId: options[1].point.id,
    quoteError: 'Не удалось уточнить условия. Попробуйте ещё раз.',
  },
}
