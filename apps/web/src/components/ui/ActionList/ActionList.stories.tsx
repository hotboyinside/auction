import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { ActionList } from './ActionList'
import { Link } from '../Link'
import { Money } from '../Money'
import { expect } from 'storybook/test'

const meta = {
  title: 'Components/ActionList',
  component: ActionList,
  decorators: [sample],
  args: {
    title: 'Мои заказы',
    items: [
      {
        id: '08',
        title: 'Ракета «Коперник»',
        details: <Money amountMinor={1250000} />,
        action: (
          <Link href="#order-8" aria-label="Открыть заказ № 08">
            Открыть
          </Link>
        ),
      },
      {
        id: '12',
        title: 'Плёночный фотоаппарат «Зенит» с объективом «Гелиос»',
        details: <Money amountMinor={870000} />,
        action: (
          <Link href="#order-12" aria-label="Открыть заказ № 12">
            Открыть
          </Link>
        ),
      },
    ],
  },
} satisfies Meta<typeof ActionList>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('region', { name: 'Мои заказы' }),
    ).toBeVisible()
    await expect(canvas.getAllByRole('heading', { level: 3 })).toHaveLength(2)
    await expect(
      canvas.getByRole('link', { name: 'Открыть заказ № 08' }),
    ).toHaveAttribute('href', '#order-8')
  },
}

export const Compact: Story = { args: { isCompact: true } }
