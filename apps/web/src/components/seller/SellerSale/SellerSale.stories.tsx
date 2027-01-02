import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'
import { longTitle } from '../../catalog/utils/fixtures'
import { claim } from '../../orders/utils/fixtures'
import { sample } from '../../ui/utils/sample'
import {
  auction,
  draft,
  photos,
  sale,
  toShip,
  reported,
  received,
} from '../utils/fixtures'
import { SellerSale } from './SellerSale'

const meta = {
  title: 'Seller/SellerSale',
  component: SellerSale,
  decorators: [sample],
  args: {
    seller: toShip,
    timeZone: auction.timeZone,
    title: draft.details.title,
    photo: photos[0]?.src ?? null,
    onReport: fn(),
    onHelp: fn(),
    onAddEvidence: fn(),
  },
} satisfies Meta<typeof SellerSale>

export default meta
type Story = StoryObj<typeof meta>
export const Paid: Story = {}
export const AwaitingPayment: Story = {
  args: { seller: sale },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.queryByLabelText('Трек-номер')).toBeNull()
    await expect(canvas.queryByText('Анна Ветрова')).toBeNull()
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await expect(args.onHelp).toHaveBeenCalledWith(sale.order.id)
    await expect(args.onReport).not.toHaveBeenCalled()
  },
}
export const CheckingPayment: Story = {
  args: {
    seller: {
      ...sale,
      order: {
        ...sale.order,
        paymentStatus: 'reconciling',
        fulfillmentHold: true,
      },
    },
  },
}
export const Cancelled: Story = {
  args: { seller: { ...sale, order: { ...sale.order, status: 'cancelled' } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Заказ отменён')).toBeVisible()
    await expect(canvas.getByText('Выплата не предусмотрена')).toBeVisible()
    await expect(
      canvas.queryByText(
        /Срок выплаты не наступил|Разбивка появится|Начислено/,
      ),
    ).toBeNull()
  },
}
export const Reported: Story = { args: { seller: reported } }
export const InTransit: Story = {
  args: {
    seller: {
      ...reported,
      actions: ['contact_support'],
      dispatch: null,
      order: {
        ...reported.order,
        shipment: { ...reported.order.shipment, status: 'in_transit' },
      },
    },
  },
}
export const OnHold: Story = {
  args: {
    seller: {
      ...toShip,
      actions: ['contact_support'],
      order: {
        ...toShip.order,
        fulfillmentHold: true,
        payoutStatus: 'blocked',
      },
    },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByLabelText('Трек-номер')).toBeNull()
    await expect(canvas.queryByText('Анна Ветрова')).toBeNull()
    await expect(args.onReport).not.toHaveBeenCalled()
  },
}
export const Claim: Story = {
  args: {
    seller: {
      ...received,
      actions: ['submit_claim_evidence', 'contact_support'],
      claimNextStep: 'Пришлите фото упаковки до отправки',
      order: {
        ...received.order,
        openClaimId: claim.id,
        payoutStatus: 'blocked',
      },
    },
  },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Добавить материалы' }),
    )
    await expect(args.onAddEvidence).toHaveBeenCalledTimes(1)
    await expect(args.onAddEvidence).toHaveBeenCalledWith(claim.id)
    await expect(args.onReport).not.toHaveBeenCalled()
  },
}
export const Refunded: Story = {
  args: {
    seller: {
      ...received,
      order: {
        ...received.order,
        refundStatus: 'succeeded',
        payoutStatus: 'blocked',
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('Возврат покупателю подтверждён'),
    ).toBeVisible()
    await expect(
      canvas.getByText('Первоначальный расчёт до возврата покупателю'),
    ).toBeVisible()
    await expect(canvas.getByText('Комиссия площадки')).toBeVisible()
    await expect(canvas.getByText('Итого до возврата')).toBeVisible()
    await expect(
      canvas.queryByText(
        /Оплата подтверждена|Начислено|Дождитесь решения|Выплата приостановлена/,
      ),
    ).toBeNull()
  },
}
export const Reconciling: Story = {
  args: {
    title: longTitle,
    photo: null,
    seller: {
      ...received,
      order: { ...received.order, payoutStatus: 'reconciling' },
    },
  },
}
