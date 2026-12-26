import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Input } from './Input'
import { expect, fn } from 'storybook/test'

const meta = {
  title: 'Components/Input',
  component: Input,
  decorators: [sample],
  args: {
    label: 'Электронная почта',
    type: 'email',
    placeholder: 'reader@example.test',
    hint: 'Отправим код для входа',
    onChange: fn(),
  },
} satisfies Meta<typeof Input>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Focus: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const input = canvas.getByLabelText(args.label)
    await userEvent.tab()
    await expect(input).toHaveFocus()
    await userEvent.type(input, 'a')
    await expect(input).toHaveValue('a')
    await expect(args.onChange).toHaveBeenCalledTimes(1)
    await userEvent.clear(input)
  },
}

export const Disabled: Story = {
  args: {
    disabled: true,
    defaultValue: 'reader@example.test',
    hint: 'Адрес уже подтверждён',
  },
}

export const Error: Story = {
  args: {
    'aria-invalid': false,
    defaultValue: 'reader@',
    error: 'Допишите домен после @',
  },
  play: async ({ canvas }) => {
    const field = canvas.getByRole('textbox')
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAccessibleDescription(
      'Отправим код для входа Допишите домен после @',
    )
  },
}
