import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import type { components } from '@auction/api-client'
import { Money } from '../../ui/Money'
import { section } from '../utils/examples'
import { lot } from '../utils/fixtures'
import { LotConditions } from './LotConditions'

const delivery = {
  point: {
    id: '0ff85b52-8cd2-44c9-90c9-346bb787cdc0',
    cityId: '0d4c5937-9e45-467b-af1d-cddbbc595404',
    city: 'Москва',
    address: 'Лесная, 5',
  },
  priceMinor: 35_000,
  estimatedDays: 3,
} satisfies components['schemas']['DeliveryOption']

const meta = {
  title: 'Catalog/LotConditions',
  component: LotConditions,
  decorators: [section],
  args: { lot },
} satisfies Meta<typeof LotConditions>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Delivery: Story = {
  args: {
    delivery: (
      <>
        {delivery.point.city}, {delivery.point.address} ·{' '}
        {delivery.estimatedDays} дня ·{' '}
        <Money amountMinor={delivery.priceMinor} />
      </>
    ),
  },
}
export const Unavailable: Story = {
  args: {
    delivery:
      'Для выбранного города пока нет пунктов выдачи. Выберите другой город.',
  },
}
