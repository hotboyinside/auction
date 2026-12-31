import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Textarea } from './Textarea'
import { expect } from 'storybook/test'

const meta = {
  title: 'Components/Textarea',
  component: Textarea,
  decorators: [sample],
  args: {
    label: 'Состояние и дефекты',
    hint: 'Укажите потёртости, следы ремонта и недостающие детали',
  },
} satisfies Meta<typeof Textarea>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Focus: Story = {
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole('textbox')
    await userEvent.tab()
    await expect(field).toHaveFocus()
    await userEvent.keyboard('Скол{Enter}на крышке')
    await expect(field).toHaveValue('Скол\nна крышке')
  },
}

export const Disabled: Story = {
  args: {
    disabled: true,
    defaultValue: 'Царапины на стекле.',
    hint: 'Во время проверки описание изменить нельзя',
  },
}

export const Error: Story = {
  args: { error: 'Опишите состояние вещи' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(meta.args.hint)).toBeNull()
    await expect(canvas.getByRole('textbox')).toHaveAccessibleDescription(
      'Опишите состояние вещи',
    )
  },
}
