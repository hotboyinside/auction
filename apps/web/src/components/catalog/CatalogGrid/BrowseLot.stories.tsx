import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState, useRef, useEffect } from 'react'
import { expect, fn, waitFor } from 'storybook/test'
import { Button } from '../../ui/Button'
import { FavoriteButton } from '../FavoriteButton'
import { LotCard } from '../LotCard'
import { LotGallery } from '../LotGallery'
import { LotPrice } from '../LotPrice'
import { LotConditions } from '../LotConditions'
import { Reminder } from '../Reminder'
import { ShareButton } from '../ShareButton'
import { lotNumber } from '../utils/presentation'
import {
  consoleLot,
  lot,
  photos,
  target,
  subscription,
} from '../utils/fixtures'
import { catalog } from '../utils/examples'
import type { ReminderInput } from '../utils/types'
import styles from './CatalogGrid.stories.module.scss'

type BrowseLotProps = {
  isOpen: boolean
  onOpen: (url: string) => void
  onFavorite: (value: boolean) => void
  onSubscribe: (input: ReminderInput) => void
  onShare: (url: string) => void
}

function BrowseLot(args: BrowseLotProps) {
  const [isOpen, setOpen] = useState(args.isOpen)
  const [isFavorite, setFavorite] = useState(false)
  const [isRequested, setRequested] = useState(false)
  const [isSharing, setSharing] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const number = lotNumber(lot.position)
  const previousOpen = useRef(isOpen)

  useEffect(() => {
    if (previousOpen.current === isOpen) {
      return
    }

    previousOpen.current = isOpen

    if (isOpen) {
      heading.current?.focus()
    } else {
      preview.current?.querySelector('a')?.focus()
    }
  }, [isOpen])

  if (!isOpen) {
    return (
      <div ref={preview} className={styles.preview}>
        <LotCard
          lot={consoleLot}
          onClick={(event) => {
            event.preventDefault()
            args.onOpen(consoleLot.publicUrl)
            setOpen(true)
          }}
        />
      </div>
    )
  }

  return (
    <div className={styles.detail}>
      <LotGallery title={lot.title} photoUrls={lot.photoUrls} />
      <div className={styles.content}>
        <div>
          Лот {number} · {lot.category.name}
        </div>
        <h1 ref={heading} tabIndex={-1}>
          {lot.title}
        </h1>
        <LotPrice {...lot} />
        <div className={styles.actions}>
          <FavoriteButton
            title={lot.title}
            isFavorite={isFavorite}
            onChange={(value) => {
              args.onFavorite(value)
              setFavorite(value)
            }}
          />
          <ShareButton
            publicUrl={lot.publicUrl}
            onShare={(url) => {
              args.onShare(url)
              setSharing(true)
            }}
          />
          {isFavorite && (
            <small role="status">Сохранено на этом устройстве</small>
          )}
          {isSharing && (
            <small role="status">
              Ссылка на лот для примера — {lot.publicUrl}
            </small>
          )}
        </div>
        <LotConditions lot={lot} />
        <Reminder
          target={target}
          subscription={
            isRequested
              ? { ...subscription, status: 'awaiting_email_confirmation' }
              : null
          }
          onSubscribe={(input) => {
            args.onSubscribe(input)
            setRequested(true)
          }}
        />
        <Button variant="secondary" onClick={() => setOpen(false)}>
          К карточке лота
        </Button>
      </div>
    </div>
  )
}

const meta = {
  title: 'Scenarios/BrowseLot',
  component: BrowseLot,
  decorators: [catalog],
  args: {
    isOpen: true,
    onOpen: fn(),
    onFavorite: fn(),
    onSubscribe: fn(),
    onShare: fn(),
  },
} satisfies Meta<typeof BrowseLot>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: lot.title }),
    ).not.toHaveFocus()
  },
}
export const Keyboard: Story = {
  args: { isOpen: false },
  play: async ({ canvas, userEvent, args }) => {
    const link = canvas.getByRole('link')
    await userEvent.tab()
    await expect(link).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(args.onOpen).toHaveBeenCalledWith(consoleLot.publicUrl)
    const heading = canvas.getByRole('heading', { name: lot.title })
    await waitFor(() => expect(heading).toHaveFocus())
    await userEvent.tab({ shift: true })
    await userEvent.keyboard(' ')
    await expect(canvas.getByRole('img')).toHaveAttribute(
      'src',
      photos.cartridge,
    )
    await userEvent.tab()
    const favorite = canvas.getByRole('button', { name: /Избранное/ })
    await expect(favorite).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(favorite).toHaveAttribute('aria-pressed', 'true')
    await expect(args.onFavorite).toHaveBeenCalledTimes(1)
    await expect(args.onFavorite).toHaveBeenCalledWith(true)
    await expect(args.onOpen).toHaveBeenCalledTimes(1)
    await expect(args.onSubscribe).not.toHaveBeenCalled()
    await expect(args.onShare).not.toHaveBeenCalled()
  },
}
