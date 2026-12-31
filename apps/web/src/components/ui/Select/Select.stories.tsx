import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Select } from './Select'
import { expect, fn } from 'storybook/test'

const meta = {
  title: 'Components/Select',
  component: Select,
  decorators: [sample],
  args: {
    label: 'Город получения',
    defaultValue: '',
    onChange: fn(),
    children: (
      <>
        <option value="" disabled>
          Выберите город
        </option>
        <option value="spb">Санкт-Петербург</option>
        <option value="msk">Москва</option>
      </>
    ),
  },
} satisfies Meta<typeof Select>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Selected: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const select = canvas.getByRole('combobox')
    await userEvent.selectOptions(select, 'spb')
    await expect(select).toHaveDisplayValue('Санкт-Петербург')
    await expect(args.onChange).toHaveBeenCalledTimes(1)
  },
}

export const Disabled: Story = {
  args: { disabled: true, hint: 'Доставка в этот город недоступна' },
}

export const Error: Story = {
  args: { hint: 'Выберите город из списка', error: 'Укажите город получения' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('Выберите город из списка')).toBeNull()
    await expect(canvas.getByRole('combobox')).toHaveAccessibleDescription(
      'Укажите город получения',
    )
  },
}

export const Loading: Story = {
  args: { disabled: true, children: <option>Загружаем города…</option> },
}

export const Empty: Story = {
  args: {
    disabled: true,
    children: <option>Нет доступных городов</option>,
    hint: 'Уточните условия у поддержки',
  },
}
