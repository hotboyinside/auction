import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'
import { section } from '../utils/examples'
import { lots, active, sold, withdrawn } from '../utils/fixtures'
import { LotQueue } from './LotQueue'
import type { LotLiveState } from '../utils/types'

function states(snapshots: LotLiveState[]) {
  return Object.fromEntries(
    snapshots.map((state, i) => {
      const lotId = lots[i]!.id

      return [lotId, { ...state, lotId }]
    }),
  )
}

const meta = {
  title: 'Catalog/LotQueue',
  component: LotQueue,
  decorators: [section],
  args: { lots },
} satisfies Meta<typeof LotQueue>

export default meta
type Story = StoryObj<typeof meta>

export const Scheduled: Story = {}
export const Active: Story = {
  args: { states: states([sold, active, withdrawn]) },
  play: async ({ canvas, userEvent }) => {
    const links = canvas.getAllByRole('link')
    await expect(links).toHaveLength(lots.length)

    for (const [index, link] of links.entries()) {
      await userEvent.tab()
      await expect(link).toHaveFocus()
      await expect(link).toHaveAttribute('href', lots[index]!.publicUrl)
    }

    await expect(links[2]).toHaveTextContent('Лот № 03')
    await expect(links[2]).toHaveTextContent('Лот снят с торгов.')
  },
}
export const Empty: Story = { args: { lots: [] } }
