import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn } from 'storybook/test'
import { Button } from '../../ui/Button'
import { claim, paid } from '../utils/fixtures'
import { sample } from '../../ui/utils/sample'
import { OrderRequest, type OrderRequestProps } from './OrderRequest'

const photo = {
  name: 'Корпус.jpg',
  status: 'ready' as const,
  id: '8a49d998-5319-4975-8806-a52688ff548b',
  expiresAt: '2027-01-16T12:00:00Z',
}

const common = {
  nowMs: Date.parse('2027-01-15T16:00:00Z'),
  files: [],
  onUpload: fn(),
  onRemove: fn(),
}

function Example(props: OrderRequestProps) {
  const [hasPhoto, setPhoto] = useState(false)

  if (props.kind !== 'claim') {
    return null
  }

  return (
    <OrderRequest
      {...props}
      files={hasPhoto ? [photo] : []}
      onUpload={(files) => {
        props.onUpload(files)
        setPhoto(true)
      }}
      onRemove={(id) => {
        props.onRemove(id)
        setPhoto(false)
      }}
    />
  )
}

const meta = {
  title: 'Orders/OrderRequest',
  component: OrderRequest,
  decorators: [sample],
  args: { orderId: paid.order.id, onSubmit: fn() },
} satisfies Meta<typeof OrderRequest>

export default meta
type Story = StoryObj<typeof meta>
export const Cancellation: Story = {
  args: { kind: 'cancellation' },
  play: async ({ canvas, args, userEvent }) => {
    const reason = 'Не смогу забрать заказ'
    await userEvent.type(canvas.getByLabelText('Причина отмены'), reason)
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await expect(args.onSubmit).toHaveBeenCalledWith({ reason })
  },
}
export const Claim: Story = { args: { kind: 'claim', ...common } }
export const AttachPhoto: Story = {
  args: { kind: 'claim', ...common },
  render: (args) => <Example {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    const message = 'Трещина на корпусе'
    await userEvent.selectOptions(canvas.getByLabelText('Причина'), 'damaged')
    await userEvent.type(canvas.getByLabelText('Сообщение'), message)
    const input = canvas.getByLabelText('Вложения')
    const file = new File(['demo'], photo.name, { type: 'image/jpeg' })
    await userEvent.upload(
      input,
      Array.from({ length: 9 }, () => file),
    )
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      /не более 8 файлов/,
    )
    await expect('onUpload' in args && args.onUpload).not.toHaveBeenCalled()
    await userEvent.upload(input, file)
    await expect('onUpload' in args && args.onUpload).toHaveBeenCalledWith([
      file,
    ])
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить претензию' }),
    )
    await expect(args.onSubmit).toHaveBeenCalledWith({
      reason: 'damaged',
      message,
      attachmentIds: [photo.id],
    })
  },
}
export const RemovePhoto: Story = {
  args: { kind: 'claim', ...common },
  render: (args) => <Example {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    const message = 'Повреждён корпус'
    await userEvent.selectOptions(canvas.getByLabelText('Причина'), 'damaged')
    await userEvent.type(canvas.getByLabelText('Сообщение'), message)
    await userEvent.upload(
      canvas.getByLabelText('Вложения'),
      new File(['demo'], photo.name, { type: 'image/jpeg' }),
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Удалить ' + photo.name }),
    )
    await expect('onRemove' in args && args.onRemove).toHaveBeenCalledWith(
      photo.id,
    )
    await expect(canvas.queryByText(/Корпус\.jpg/)).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить претензию' }),
    )
    await expect(args.onSubmit).toHaveBeenCalledWith({
      reason: 'damaged',
      message,
      attachmentIds: [],
    })
  },
}
export const Evidence: Story = {
  args: { kind: 'evidence', claimId: claim.id, ...common, files: [photo] },
  play: async ({ canvas, userEvent, args }) => {
    const message = 'Прикладываю фото'
    await userEvent.type(canvas.getByLabelText('Сообщение'), message)
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить материалы' }),
    )
    await expect(args.onSubmit).toHaveBeenCalledWith({
      message,
      attachmentIds: [photo.id],
    })
  },
}
export const Processing: Story = {
  args: {
    kind: 'evidence',
    claimId: claim.id,
    ...common,
    files: [{ ...photo, status: 'processing' }],
  },
  play: async ({ canvas, args }) => {
    await expect(
      canvas.getByRole('button', { name: 'Отправить материалы' }),
    ).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const Rejected: Story = {
  args: {
    kind: 'evidence',
    claimId: claim.id,
    ...common,
    files: [{ ...photo, status: 'rejected' }],
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(
      canvas.getByRole('button', { name: 'Отправить материалы' }),
    ).toBeDisabled()
    await userEvent.click(canvas.getByRole('button', { name: /Удалить/ }))
    await expect('onRemove' in args && args.onRemove).toHaveBeenCalledWith(
      photo.id,
    )
  },
}
export const Pending: Story = {
  args: { kind: 'cancellation', isPending: true },
}
export const Error: Story = {
  args: { kind: 'claim', ...common, error: 'Не удалось отправить претензию' },
}
export const Uploading: Story = {
  args: { kind: 'claim', ...common, isUploading: true },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByLabelText('Вложения')).toBeDisabled()
    await expect(
      canvas.getByRole('button', { name: 'Отправить претензию' }),
    ).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const Expired: Story = {
  args: {
    kind: 'evidence',
    claimId: claim.id,
    ...common,
    files: [photo],
    nowMs: Date.parse(photo.expiresAt),
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText(/Срок загрузки истёк/)).toBeVisible()
    await expect(
      canvas.getByRole('button', { name: 'Отправить материалы' }),
    ).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

function ChangeTarget(props: OrderRequestProps) {
  const [hasSwitched, setSwitched] = useState(false)
  const nextId = 'c0d0a128-bfa2-4521-bc8f-c54949744895'
  const isEvidence = props.kind === 'evidence'
  const updated = isEvidence
    ? { ...props, claimId: nextId }
    : { ...props, orderId: nextId }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setSwitched(true)}
        disabled={hasSwitched}
      >
        {isEvidence ? 'Открыть другую претензию' : 'Открыть другой заказ'}
      </Button>
      <OrderRequest {...(hasSwitched ? updated : props)} />
    </>
  )
}

export const SwitchOrder: Story = {
  args: { kind: 'cancellation' },
  render: (args) => <ChangeTarget {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(
      canvas.getByLabelText('Причина отмены'),
      'Отменить первый заказ',
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Открыть другой заказ' }),
    )
    const field = canvas.getByLabelText('Причина отмены')
    await expect(field).toHaveValue('')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить запрос' }),
    )
    await expect(args.onSubmit).not.toHaveBeenCalled()
    await userEvent.type(field, 'Причина для второго заказа')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить запрос' }),
    )
    await expect(args.onSubmit).toHaveBeenCalledWith({
      reason: 'Причина для второго заказа',
    })
  },
}

export const SwitchClaim: Story = {
  args: { kind: 'evidence', claimId: claim.id, ...common },
  render: (args) => <ChangeTarget {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByLabelText('Сообщение'), 'Первое обращение')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Открыть другую претензию' }),
    )
    await expect(canvas.getByLabelText('Сообщение')).toHaveValue('')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить материалы' }),
    )
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
