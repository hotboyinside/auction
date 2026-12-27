import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'
import { useState } from 'react'
import { AuctionCard } from '../AuctionCard'
import { LotCard } from '../LotCard'
import { catalog } from '../utils/examples'
import { lots, auction, active, sold, longTitle } from '../utils/fixtures'
import { CatalogGrid, type CatalogGridProps } from './CatalogGrid'
import styles from './CatalogGrid.stories.module.scss'

function Selection({ isBoundary = false }: { isBoundary?: boolean }) {
  const [favorites, setFavorites] = useState<string[]>([])

  return (
    <>
      <AuctionCard auction={{ ...auction, status: 'live' }} isDetail />
      <h2 className={styles.title}>Лоты аукциона</h2>
      <CatalogGrid>
        {lots.map((item, index) => {
          const lot =
            isBoundary && index === 0
              ? {
                  ...item,
                  title: longTitle,
                  position: 100,
                  startPriceMinor: 9_000_000_012_345_678,
                  thumbnailUrl: null,
                }
              : item

          const favorite = {
            isFavorite: favorites.includes(item.id),
            onChange: (value: boolean) =>
              setFavorites(
                value
                  ? [...favorites, item.id]
                  : favorites.filter((id) => id !== item.id),
              ),
          }

          let live

          if (!isBoundary && index === 0) {
            live = {
              ...sold,
              lotId: item.id,
              currentPriceMinor: 125_000,
              outcome: { ...sold.outcome!, finalPriceMinor: 125_000 },
            }
          }

          if (index === 1) {
            live = active
          }

          return (
            <LotCard key={item.id} lot={lot} live={live} favorite={favorite} />
          )
        })}
      </CatalogGrid>
    </>
  )
}

const meta = {
  title: 'Catalog/CatalogGrid',
  component: CatalogGrid,
  decorators: [catalog],
  args: {},
} satisfies Meta<typeof CatalogGrid>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => <Selection />,
  play: async ({ canvas }) => {
    const cards = canvas.getAllByRole('link')
    await expect(cards).toHaveLength(4)
    const width = window.innerWidth
    let columns = 2

    if (width >= 992) {
      columns = 4
    } else if (width >= 720) {
      columns = 3
    }

    await expect(
      cards.filter(
        (card) =>
          card.getBoundingClientRect().top ===
          cards[0]!.getBoundingClientRect().top,
      ),
    ).toHaveLength(columns)
  },
}
export const LongTitle: Story = { render: () => <Selection isBoundary /> }
export const Empty: Story = {}
export const Loading: Story = { args: { status: 'loading' } }
const error = { status: 'error', onRetry: fn() } satisfies CatalogGridProps
export const Error: Story = {
  args: error,
  play: async ({ userEvent }) => {
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await expect(error.onRetry).toHaveBeenCalledTimes(1)
    await expect(error.onRetry).toHaveBeenCalledWith()
  },
}
export const Retrying: Story = {
  args: { ...error, isRetrying: true },
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole('button')
    await expect(button).toBeDisabled()
    await userEvent.click(button)
    await expect(error.onRetry).not.toHaveBeenCalled()
  },
}
