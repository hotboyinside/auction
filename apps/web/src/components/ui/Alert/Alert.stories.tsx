import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Alert } from './Alert'

const meta = {
  title: 'Components/Alert',
  component: Alert,
  decorators: [sample],
  args: {
    title: 'Проверьте почту',
    children: 'Введите код из письма. Если письма нет, проверьте папку «Спам».',
  },
} satisfies Meta<typeof Alert>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Success = {
  args: {
    tone: 'success',
    title: 'Почта подтверждена',
    children: 'Теперь можно выбрать пункт выдачи.',
  },
} satisfies Story

export const Warning = {
  args: {
    tone: 'warning',
    title: 'Потеряна связь',
    children: 'Данные могут быть устаревшими. Восстанавливаем соединение.',
  },
} satisfies Story

export const Error = {
  args: {
    tone: 'danger',
    title: 'Код не подошёл',
    children: 'Проверьте цифры из последнего письма или запросите новый код.',
  },
} satisfies Story

export const AllTones: Story = {
  render: () => (
    <>
      <Alert {...meta.args} />
      <Alert {...Success.args} />
      <Alert {...Warning.args} />
      <Alert {...Error.args} />
    </>
  ),
}
