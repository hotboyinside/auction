import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Switch } from './Switch'
import type { ComponentProps } from 'react'
import { useArgs } from 'storybook/preview-api'
import { StoryToggle } from '../utils/StoryToggle'
import { expect, fn, waitFor } from 'storybook/test'

const meta = {
  title: 'Components/Switch',
  component: Switch,
  decorators: [sample],
  args: {
    isPressed: false,
    onPressedChange: fn(),
    children: 'Напомнить о начале торгов',
  },
} satisfies Meta<typeof Switch>

export default meta

type Story = StoryObj<typeof meta>

function Example(args: ComponentProps<typeof Switch>) {
  const [, updateArgs] = useArgs<typeof args>()

  return (
    <StoryToggle
      isEnabled={args.isPressed}
      onChange={(isPressed) => updateArgs({ isPressed })}
    >
      {(isPressed, setIsPressed) => (
        <Switch
          {...args}
          isPressed={isPressed}
          onPressedChange={(value) => {
            setIsPressed(value)
            args.onPressedChange(value)
          }}
        />
      )}
    </StoryToggle>
  )
}

export const Default: Story = {
  render: Example,
  play: async ({ canvas, args, userEvent }) => {
    const button = canvas.getByRole('button')
    await userEvent.tab()
    await expect(button).toHaveFocus()
    await userEvent.keyboard(' ')
    await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'))
    await expect(args.onPressedChange).toHaveBeenCalledWith(true)
    await userEvent.click(button)
    await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'false'))
    await expect(args.onPressedChange).toHaveBeenLastCalledWith(false)
    await expect(args.onPressedChange).toHaveBeenCalledTimes(2)
  },
}

export const Pressed: Story = {
  render: Example,
  args: { isPressed: true, children: <span>Напомнить о начале торгов</span> },
}

export const Disabled: Story = {
  args: { disabled: true },
  render: (args) => (
    <>
      <Switch {...args} aria-describedby="reason" />
      <small id="reason">Подтвердите почту для напоминаний.</small>
    </>
  ),
  play: async ({ args, userEvent, canvas }) => {
    await userEvent.click(canvas.getByRole('button'))
    await expect(args.onPressedChange).not.toHaveBeenCalled()
  },
}
