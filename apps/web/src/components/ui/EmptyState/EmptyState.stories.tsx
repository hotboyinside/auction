import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { EmptyState } from './EmptyState'
import { Link } from '../Link'

const meta = {
  title: 'Components/EmptyState',
  component: EmptyState,
  decorators: [sample],
  args: {
    title: 'Ставок пока нет',
    children: 'Здесь появятся ваши заявки на этот лот.',
  },
} satisfies Meta<typeof EmptyState>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithAction: Story = {
  args: {
    title: 'В избранном пока пусто',
    children:
      'Отметьте интересный лот в каталоге, чтобы вернуться к нему позже.',
    action: <Link href="#catalog">Открыть каталог</Link>,
  },
}
