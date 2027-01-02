import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, waitFor } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import { auction, toShip, reported, received, sale } from '../utils/fixtures'
import { ShipmentForm, type ShipmentFormProps } from './ShipmentForm'

function Example(props: ShipmentFormProps) {
  const [seller, setSeller] = useState(props.seller)
  const [error, setError] = useState(props.error)
  const [hasConflict, setHasConflict] = useState(!!props.onReloadConflict)

  function reload() {
    props.onReloadConflict?.()
    setHasConflict(false)
    setSeller(received)
  }

  return (
    <ShipmentForm
      {...props}
      seller={seller}
      error={error}
      onReloadConflict={hasConflict ? reload : undefined}
      onReport={(input, version) => {
        props.onReport(input, version)
        setError(undefined)
        setSeller({
          ...seller,
          order: {
            ...seller.order,
            version: version + 1,
            shipment: {
              ...seller.order.shipment,
              ...input,
              status: 'reported',
            },
          },
        })
      }}
    />
  )
}

const meta = {
  title: 'Seller/ShipmentForm',
  component: ShipmentForm,
  decorators: [sample],
  args: { seller: toShip, timeZone: auction.timeZone, onReport: fn() },
  render: (args) => <Example {...args} />,
} satisfies Meta<typeof ShipmentForm>

export default meta
type Story = StoryObj<typeof meta>
export const AwaitingShipment: Story = {}
export const EnterTracking: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const trackingNumber = 'RU54970'
    await userEvent.tab()
    const input = canvas.getByLabelText('Трек-номер')
    await expect(input).toHaveFocus()
    await userEvent.keyboard('   {Enter}')
    await expect(input).toHaveAccessibleDescription('Заполните поле')
    await expect(args.onReport).not.toHaveBeenCalled()
    await userEvent.keyboard(trackingNumber + '{Enter}')
    await expect(args.onReport).toHaveBeenCalledTimes(1)
    await expect(args.onReport).toHaveBeenCalledWith(
      { trackingNumber },
      toShip.order.version,
    )
    await expect(canvas.getByText('Ждём подтверждения приёма')).toHaveFocus()
    await expect(
      canvas.getByLabelText('Трек-номер'),
    ).toHaveAccessibleDescription('Приём посылки подтвердит перевозчик')
  },
}
export const Reported: Story = { args: { seller: reported } }
export const ChangeTracking: Story = {
  args: { seller: reported },
  play: async ({ canvas, userEvent, args }) => {
    await expect(
      canvas.getByRole('button', { name: 'Изменить трек' }),
    ).toBeDisabled()
    await userEvent.tab()
    await userEvent.keyboard('{Control>}a{/Control}NEW-123{Enter}')
    await expect(args.onReport).toHaveBeenCalledTimes(1)
    await expect(args.onReport).toHaveBeenCalledWith(
      { trackingNumber: 'NEW-123' },
      reported.order.version,
    )
    await expect(canvas.getByText('NEW-123')).toBeVisible()
    await expect(canvas.getByText('Ждём подтверждения приёма')).toHaveFocus()
  },
}
export const VersionConflict: Story = {
  args: { seller: reported, onReloadConflict: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await waitFor(() =>
      expect(canvas.getByText('Заказ изменился')).toBeVisible(),
    )
    await expect(
      canvas.queryByText(/ПВЗ|Анна Ветрова|000 123|PK-4056|Срок отправки/),
    ).toBeNull()
    await expect(canvas.queryByLabelText('Трек-номер')).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Обновить заказ' }),
    )
    await expect(args.onReloadConflict).toHaveBeenCalledTimes(1)
    await expect(args.onReport).not.toHaveBeenCalled()
    await expect(canvas.queryByLabelText('Трек-номер')).toBeNull()
    await expect(canvas.getByText(/Для изменения трека/)).toBeVisible()
  },
}
export const ConflictBeforeShipment: Story = {
  args: { onReloadConflict: fn(), isPending: true },
  play: async ({ canvas, args }) => {
    await waitFor(() =>
      expect(canvas.getByText('Заказ изменился')).toBeVisible(),
    )
    await expect(
      canvas.queryByText(/Передайте посылку|ПВЗ|Анна Ветрова|Срок отправки/),
    ).toBeNull()
    await expect(canvas.queryByLabelText('Трек-номер')).toBeNull()
    await expect(
      canvas.getByRole('button', { name: 'Обновляем' }),
    ).toBeDisabled()
    await expect(args.onReport).not.toHaveBeenCalled()
  },
}
export const WaitingPayment: Story = { args: { seller: sale } }
export const Delivered: Story = { args: { seller: received } }
export const Saving: Story = {
  args: { isPending: true },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByLabelText('Трек-номер')).toBeDisabled()
    await userEvent.dblClick(canvas.getByRole('button', { name: 'Отправляем' }))
    await expect(args.onReport).not.toHaveBeenCalled()
  },
}
export const Retry: Story = {
  args: { error: 'Не удалось сохранить трек. Повторите отправку' },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByLabelText('Трек-номер'), 'RU-001')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Сохранить трек' }),
    )
    await expect(args.onReport).toHaveBeenCalledWith(
      { trackingNumber: 'RU-001' },
      toShip.order.version,
    )
    await expect(canvas.queryByRole('alert')).toBeNull()
  },
}
