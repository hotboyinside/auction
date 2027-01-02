import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import { auction, sale, received } from '../utils/fixtures'
import type { SellerOrder } from '../utils/types'
import { PayoutBreakdown } from './PayoutBreakdown'

function payout(
  payoutStatus: SellerOrder['order']['payoutStatus'],
): SellerOrder {
  return { ...received, order: { ...received.order, payoutStatus } }
}

const meta = {
  title: 'Seller/PayoutBreakdown',
  component: PayoutBreakdown,
  decorators: [sample],
  args: { seller: received, timeZone: auction.timeZone },
} satisfies Meta<typeof PayoutBreakdown>

export default meta
type Story = StoryObj<typeof meta>
export const NotDue: Story = {}
export const NoCalculation: Story = { args: { seller: sale } }
export const Blocked: Story = { args: { seller: payout('blocked') } }
export const Processing: Story = { args: { seller: payout('processing') } }
export const Reconciling: Story = {
  args: { seller: payout('reconciling') },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Проверяем выплату')).toBeVisible()
    await expect(canvas.getByText('Комиссия площадки')).toBeVisible()
    await expect(canvas.queryByText('Выплачено')).toBeNull()
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}
export const Failed: Story = { args: { seller: payout('failed') } }
export const Succeeded: Story = { args: { seller: payout('succeeded') } }
export const RefundAfterPayout: Story = {
  args: {
    seller: {
      ...received,
      order: {
        ...received.order,
        refundStatus: 'succeeded',
        payoutStatus: 'succeeded',
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Выплата подтверждена')).toBeVisible()
    await expect(canvas.getByText('Выплачено')).toBeVisible()
    await expect(canvas.getByText(/Первоначальный расчёт/)).toBeVisible()
  },
}
export const RefundWithoutCalculation: Story = {
  args: {
    seller: {
      ...received,
      proceeds: null,
      order: {
        ...received.order,
        refundStatus: 'succeeded',
        payoutStatus: 'blocked',
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Данных о сумме выплаты нет/)).toBeVisible()
    await expect(
      canvas.queryByText(/Разбивка появится|Дождитесь решения/),
    ).toBeNull()
  },
}
const grossMinor = Number.MAX_SAFE_INTEGER
export const LargeAmount: Story = {
  args: {
    seller: {
      ...received,
      order: {
        ...received.order,
        totalMinor: grossMinor,
        lotPriceMinor: grossMinor - received.order.deliveryMinor,
      },
      proceeds: {
        grossMinor,
        platformCommissionMinor: 21000,
        netMinor: grossMinor - 21000,
      },
    },
  },
}
