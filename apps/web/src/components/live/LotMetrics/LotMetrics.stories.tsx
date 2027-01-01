import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect } from 'storybook/test'
import { active } from '../../catalog/utils/fixtures'
import { Button } from '../../ui/Button'
import { sample } from '../../ui/utils/sample'
import { deadline, extended, metrics } from '../utils/fixtures'
import { LotMetrics, type LotMetricsProps } from './LotMetrics'

function ExtensionExample(props: LotMetricsProps) {
  const [hasExtended, setExtended] = useState(false)

  return (
    <>
      <LotMetrics
        {...props}
        live={hasExtended ? extended : active}
        hasExtended={hasExtended}
      />
      <Button variant="secondary" onClick={() => setExtended(true)}>
        Получить продление
      </Button>
    </>
  )
}

const meta = {
  title: 'Live/LotMetrics',
  component: LotMetrics,
  decorators: [sample],
  args: metrics,
} satisfies Meta<typeof LotMetrics>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Closing: Story = {
  args: { nowMs: Date.parse('2026-12-27T16:04:29.800Z') },
}
export const Stale: Story = { args: { isStale: true } }
export const Extended: Story = {
  args: { live: extended, nowMs: deadline, hasExtended: true },
}
export const Zero: Story = {
  args: { nowMs: deadline },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('timer')).toHaveTextContent('00:00')
    await expect(canvas.getByRole('status')).toHaveTextContent('Ожидаем итог')
  },
}
export const ExtensionAfterZero: Story = {
  args: { nowMs: deadline },
  render: (args) => <ExtensionExample {...args} />,
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('timer')).toHaveTextContent('00:00')
    await userEvent.click(canvas.getByRole('button'))
    await expect(canvas.getByRole('timer')).toHaveTextContent('00:15')
    await expect(canvas.getByText('19:04:45')).toBeVisible()
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Время торгов продлено',
    )
    await expect(canvas.queryByText('Ожидаем итог')).toBeNull()
  },
}
