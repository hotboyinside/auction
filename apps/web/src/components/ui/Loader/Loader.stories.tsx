import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Loader } from './Loader'

const meta = {
  title: 'Components/Loader',
  component: Loader,
  decorators: [sample],
} satisfies Meta<typeof Loader>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Loading: Story = { args: { label: 'Загружаем лоты…' } }
