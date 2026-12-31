import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState, type ComponentProps } from 'react'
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
    hint: 'Укажите адрес, к которому у вас есть доступ',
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
  play: async ({ canvas, args }) => {
    const field = canvas.getByRole('textbox')
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAccessibleDescription(args.error)
    await expect(canvas.queryByText(meta.args.hint)).toBeNull()
  },
}

function CorrectionExample(props: ComponentProps<typeof Input>) {
  const [hasError, setHasError] = useState(false)

  return (
    <Input
      {...props}
      error={hasError ? 'Допишите домен после @' : undefined}
      onChange={(event) => {
        setHasError(event.target.value.endsWith('@'))
        props.onChange?.(event)
      }}
    />
  )
}

export const Correction: Story = {
  render: (args) => <CorrectionExample {...args} />,
  play: async ({ canvas, args, userEvent }) => {
    const field = canvas.getByRole('textbox')
    await expect(field).toHaveAccessibleDescription(args.hint)
    await userEvent.type(field, 'reader@')
    await expect(canvas.queryByText(meta.args.hint)).toBeNull()
    await expect(field).toHaveAccessibleDescription('Допишите домен после @')
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await userEvent.type(field, 'example.test')
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(field).toHaveAccessibleDescription(args.hint)
    await expect(field).toHaveAttribute('aria-invalid', 'false')
    await expect(field).toHaveFocus()
  },
}
