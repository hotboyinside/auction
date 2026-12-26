import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Link } from './Link'
import { expect, fn } from 'storybook/test'

const meta = {
  title: 'Components/Link',
  component: Link,
  decorators: [sample],
  args: { children: 'Условия получения лота', href: '#delivery' },
} satisfies Meta<typeof Link>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Focus: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab()
    await expect(canvas.getByRole('link')).toHaveFocus()
  },
}

export const Activate: Story = {
  args: { onClick: fn((event) => event.preventDefault()) },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByRole('link')).toHaveAttribute('href', args.href)
    await expect(args.onClick).toHaveBeenCalledTimes(1)
  },
}
