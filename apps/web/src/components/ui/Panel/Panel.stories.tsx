import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Panel } from './Panel'
import { Badge } from '../Badge'
import { Money } from '../Money'
import { Button } from '../Button'

const meta = {
  title: 'Components/Panel',
  component: Panel,
  decorators: [sample],
  args: {
    children: (
      <>
        <Badge>Лот № 08</Badge>
        <strong>Ракета «Коперник»</strong>
        <span>
          Стартовая цена · <Money amountMinor={1250000} />
        </span>
        <Button>Условия участия</Button>
      </>
    ),
  },
} satisfies Meta<typeof Panel>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const LongText: Story = {
  args: {
    children: (
      <>
        <strong>Условия передачи</strong>После оплаты продавец упакует часы и
        отправит их в выбранный пункт выдачи. Номер для отслеживания появится в
        заказе.
      </>
    ),
  },
}
