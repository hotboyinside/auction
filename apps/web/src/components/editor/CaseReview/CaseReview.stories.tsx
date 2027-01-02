import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, waitFor } from 'storybook/test'
import { auction, claim, disputed, ticket } from '../utils/fixtures'
import { editorSample } from '../utils/sample'
import { LotGallery } from '../../catalog/LotGallery'
import { photos } from '../../catalog/utils/fixtures'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { CaseReview, type CaseReviewProps } from './CaseReview'

const meta = {
  title: 'Editor/CaseReview',
  component: CaseReview,
  decorators: [editorSample],
} satisfies Meta<typeof CaseReview>

export default meta
type Story = StoryObj<typeof meta>
const support = {
  kind: 'ticket',
  timeZone: auction.timeZone,
  ticket,
  orderId: disputed.order.id,
  lotId: null,
  initialMessage: 'Передали ли посылку перевозчику?',
  contactEmail: 'collector@example.test',
  onReply: fn(),
} as const

const review = {
  kind: 'claim',
  timeZone: auction.timeZone,
  claim,
  editor: disputed,
  onDecision: fn(),
  onOpenAttachment: fn(),
} as const

export const Support: Story = {
  args: support,
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText(support.initialMessage)).toBeVisible()
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Ответ' }),
      'Проверяем у перевозчика',
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить ответ' }),
    )

    if (args.kind === 'ticket') {
      await waitFor(() =>
        expect(args.onReply).toHaveBeenCalledWith(ticket.id, {
          message: 'Проверяем у перевозчика',
          status: 'waiting',
        }),
      )
    }
  },
}
export const Sent: Story = {
  args: {
    ...support,
    ticket: {
      ...ticket,
      status: 'resolved',
      reply: 'Посылку приняли. Статус обновлён',
    },
  },
}
export const Claim: Story = {
  args: review,
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Одобрить полный возврат' }),
    )
    await expect(canvas.queryByRole('spinbutton')).toBeNull()
    await expect(canvas.getByRole('dialog')).toHaveTextContent(
      'Вся сумма заказа с доставкой',
    )
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Причина' }),
      'Повреждение подтверждено',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))

    if (args.kind === 'claim') {
      await waitFor(() =>
        expect(args.onDecision).toHaveBeenCalledWith(
          claim.id,
          { action: 'approve_refund', reason: 'Повреждение подтверждено' },
          claim.version,
        ),
      )
    }

    await expect(canvas.queryByText('Деньги возвращены')).toBeNull()
  },
}
export const AwaitingReturn: Story = {
  args: { ...review, claim: { ...claim, status: 'awaiting_return' } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Одобрить полный возврат' }),
    ).toBeDisabled()
  },
}
export const Refunded: Story = {
  args: {
    ...review,
    claim: {
      ...claim,
      status: 'resolved_refund',
      resolution: 'Повреждение при доставке',
    },
    editor: {
      ...disputed,
      order: {
        ...disputed.order,
        openClaimId: null,
        refundStatus: 'succeeded',
      },
    },
  },
}
export const Conflict: Story = { args: { ...review, onReloadConflict: fn() } }
export const Pending: Story = { args: { ...support, isPending: true } }

const attachmentId = 'c0dd8f46-3145-4db4-bf76-36ce2e14f312'

function AttachmentPreview(props: CaseReviewProps) {
  const [isOpen, setOpen] = useState(false)

  if (props.kind !== 'claim') {
    return null
  }

  return (
    <>
      <CaseReview
        {...props}
        onOpenAttachment={(claimId, id) => {
          props.onOpenAttachment(claimId, id)
          setOpen(id === attachmentId)
        }}
      />
      {isOpen && (
        <Dialog isOpen title="Фото покупателя" onClose={() => setOpen(false)}>
          <LotGallery
            title="Корпус консоли"
            photoUrls={[photos.console]}
            loading="eager"
          />
          <Button onClick={() => setOpen(false)}>Закрыть</Button>
        </Dialog>
      )}
    </>
  )
}

export const Evidence: Story = {
  args: {
    ...review,
    claim: {
      ...claim,
      evidence: [
        {
          id: 'a254448c-7c06-48e9-b60b-bb37619a1467',
          actorRole: 'buyer',
          createdAt: '2027-01-15T14:10:00Z',
          message: 'Прикладываю фото корпуса',
          attachmentIds: [attachmentId],
        },
        {
          id: '278bf695-ce95-4d51-88ac-bb73d3c070ce',
          actorRole: 'seller',
          createdAt: '2027-01-15T14:20:00Z',
          message: 'При отправке повреждений не было',
          attachmentIds: [],
        },
      ],
    },
  },
  render: (args) => <AttachmentPreview {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText('Покупатель')).toBeVisible()
    await expect(
      canvas.getByText('При отправке повреждений не было'),
    ).toBeVisible()
    await expect(canvas.getByText('Продавец')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Вложение 1' }))
    await expect(canvas.getByRole('dialog')).toHaveTextContent(
      'Фото покупателя',
    )
    await waitFor(() => expect(canvas.getByRole('img')).toBeVisible())
    await userEvent.click(canvas.getByRole('button', { name: 'Закрыть' }))
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    await expect(
      canvas.getByRole('button', { name: 'Вложение 1' }),
    ).toHaveFocus()

    if (args.kind === 'claim') {
      await expect(args.onOpenAttachment).toHaveBeenCalledWith(
        claim.id,
        attachmentId,
      )
      await expect(args.onDecision).not.toHaveBeenCalled()
    }
  },
}
