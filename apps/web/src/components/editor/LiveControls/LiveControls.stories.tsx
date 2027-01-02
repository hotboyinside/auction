import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fireEvent, fn, waitFor } from 'storybook/test'
import { active, consoleLot } from '../../catalog/utils/fixtures'
import { auction, buyerId, live, paused } from '../utils/fixtures'
import { editorSample } from '../utils/sample'
import { LiveControls, type LiveControlsProps } from './LiveControls'

const lot = {
  id: consoleLot.id,
  title: consoleLot.title,
  position: consoleLot.position,
  bidder: { buyerId, isBlocked: true },
}

const resumeAt = '2026-12-27T16:30:00.000Z'
const announced = { ...paused, resumeAt }
const meta = {
  title: 'Editor/LiveControls',
  component: LiveControls,
  decorators: [editorSample],
  args: {
    snapshot: live,
    lot,
    title: auction.title,
    timeZone: auction.timeZone,
    onTransition: fn(),
    onBidderReview: fn(),
  },
} satisfies Meta<typeof LiveControls>

export default meta
type Story = StoryObj<typeof meta>

export const Live: Story = {}
export const Block: Story = {
  args: { lot: { ...lot, bidder: { buyerId, isBlocked: false } } },
}
export const Unblock: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Снять блокировку' }),
    )
    await expect(canvas.getByRole('dialog')).toHaveTextContent(
      'Прежние решения по ставкам сохранятся',
    )
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Причина' }),
      'Ошибка проверки',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))
    await waitFor(() =>
      expect(args.onBidderReview).toHaveBeenCalledWith(lot.id, {
        buyerId,
        action: 'unblock',
        reason: 'Ошибка проверки',
      }),
    )
    await expect(args.onTransition).not.toHaveBeenCalled()
  },
}

function LiveUpdate({
  props,
  hasNewLot = false,
}: {
  props: LiveControlsProps
  hasNewLot?: boolean
}) {
  const [hasUpdate, setUpdate] = useState(false)
  const nextId = hasNewLot ? '3d073cf5-2588-4357-8388-125645d06c82' : lot.id
  const next = {
    ...active,
    lotId: nextId,
    currentPriceMinor: active.nextBidMinor,
    lotVersion: active.lotVersion + 1,
  }

  return (
    <div
      onChangeCapture={(event) => {
        if (event.target instanceof HTMLTextAreaElement) {
          setUpdate(true)
        }
      }}
    >
      <LiveControls
        {...props}
        lot={
          hasUpdate && hasNewLot
            ? { id: nextId, position: 3, title: 'Геймпад' }
            : lot
        }
        snapshot={
          hasUpdate
            ? {
                ...live,
                auctionVersion: live.auctionVersion + 1,
                activeLot: next,
              }
            : live
        }
      />
    </div>
  )
}

export const PauseDuringBid: Story = {
  render: (props) => <LiveUpdate props={props} />,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Приостановить торги' }),
    )
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Причина' }),
      'Нет связи',
    )
    await expect(canvas.getByRole('textbox', { name: 'Причина' })).toHaveValue(
      'Нет связи',
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отменить лот и поставить на паузу' }),
    )
    await waitFor(() =>
      expect(args.onTransition).toHaveBeenCalledWith({
        action: 'pause',
        reason: 'Нет связи',
        reasonCode: 'service_outage',
        expectedAuctionVersion: live.auctionVersion + 1,
        expectedActiveLotId: lot.id,
      }),
    )
  },
}
export const LotChanged: Story = {
  render: (props) => <LiveUpdate props={props} hasNewLot />,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Приостановить торги' }),
    )
    await userEvent.type(canvas.getByRole('textbox', { name: 'Причина' }), 'А')
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    await expect(canvas.getByRole('heading', { name: /Лот № 3/ })).toBeVisible()
    await expect(args.onTransition).not.toHaveBeenCalled()
  },
}

export const UnknownResume: Story = { args: { snapshot: paused } }
export const Announce: Story = {
  args: { snapshot: paused },
  play: async ({ canvas, userEvent, args }) => {
    await fireEvent.change(canvas.getByLabelText('Новое время в UTC'), {
      target: { value: '2026-12-27T16:30' },
    })
    await userEvent.click(
      canvas.getByRole('button', { name: 'Объявить время' }),
    )
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Причина' }),
      'Согласовали',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))
    await waitFor(() =>
      expect(args.onTransition).toHaveBeenCalledWith({
        expectedActiveLotId: null,
        expectedAuctionVersion: paused.auctionVersion,
        action: 'schedule_resume',
        reasonCode: 'schedule_updated',
        reason: 'Согласовали',
        resumeAt,
      }),
    )
    await expect(args.onTransition).toHaveBeenCalledTimes(1)
  },
}

function StaleTime(props: LiveControlsProps) {
  const [hasElapsed, setElapsed] = useState(false)

  return (
    <div
      onChangeCapture={(event) => {
        if (event.target instanceof HTMLTextAreaElement) {
          setElapsed(true)
        }
      }}
    >
      <LiveControls
        {...props}
        snapshot={hasElapsed ? { ...paused, serverNow: resumeAt } : paused}
      />
    </div>
  )
}

export const TimeElapsedInDialog: Story = {
  render: (props) => <StaleTime {...props} />,
  play: async ({ canvas, userEvent, args }) => {
    await fireEvent.change(canvas.getByLabelText('Новое время в UTC'), {
      target: { value: '2026-12-27T16:30' },
    })
    await userEvent.click(
      canvas.getByRole('button', { name: 'Объявить время' }),
    )
    await userEvent.type(canvas.getByRole('textbox', { name: 'Причина' }), 'А')
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    await expect(
      canvas.getByRole('button', { name: 'Объявить время' }),
    ).toBeDisabled()
    await expect(args.onTransition).not.toHaveBeenCalled()
  },
}
export const ClearSchedule: Story = {
  args: { snapshot: announced },
  play: async ({ canvas, userEvent, args }) => {
    await expect(
      canvas.getByRole('button', { name: 'Возобновить торги' }),
    ).toBeDisabled()
    await userEvent.click(canvas.getByRole('button', { name: 'Снять время' }))
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Причина' }),
      'Нужна проверка',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))
    await waitFor(() =>
      expect(args.onTransition).toHaveBeenCalledWith({
        expectedActiveLotId: null,
        expectedAuctionVersion: paused.auctionVersion,
        action: 'schedule_resume',
        reasonCode: 'schedule_updated',
        reason: 'Нужна проверка',
        resumeAt: null,
      }),
    )
    await expect(args.onTransition).toHaveBeenCalledTimes(1)
  },
}
export const ManualResume: Story = {
  args: { snapshot: { ...announced, serverNow: resumeAt } },
  play: async ({ canvas, userEvent, args }) => {
    await expect(args.onTransition).not.toHaveBeenCalled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Возобновить торги' }),
    )
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Причина' }),
      'Связь восстановлена',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))
    await waitFor(() =>
      expect(args.onTransition).toHaveBeenCalledWith({
        expectedActiveLotId: null,
        expectedAuctionVersion: paused.auctionVersion,
        action: 'resume',
        reasonCode: 'service_restored',
        reason: 'Связь восстановлена',
      }),
    )
  },
}
export const VersionConflict: Story = { args: { onReloadConflict: fn() } }
export const Saving: Story = { args: { isPending: true } }

export const ResumeWithoutNewSnapshot: Story = {
  args: { snapshot: { ...paused, resumeAt: '2026-12-27T16:03:00.250Z' } },
  play: async ({ canvas, args }) => {
    await waitFor(() =>
      expect(
        canvas.getByRole('button', { name: 'Возобновить торги' }),
      ).toBeEnabled(),
    )
    await expect(args.onTransition).not.toHaveBeenCalled()
  },
}

export const ScheduleWithoutNewSnapshot: Story = {
  args: { snapshot: paused },
  play: async ({ canvas, args }) => {
    await fireEvent.change(canvas.getByLabelText('Новое время в UTC'), {
      target: { value: '2026-12-27T16:03:00.250' },
    })
    await waitFor(() =>
      expect(canvas.getByText('Укажите время позже текущего')).toBeVisible(),
    )
    await expect(
      canvas.getByRole('button', { name: 'Объявить время' }),
    ).toBeDisabled()
    await expect(args.onTransition).not.toHaveBeenCalled()
  },
}
