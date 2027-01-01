import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, waitFor, within } from 'storybook/test'
import { section } from '../../catalog/utils/examples'
import {
  auction,
  longTitle,
  lots,
  opened,
  scheduled,
  sold,
} from '../../catalog/utils/fixtures'
import { options, quoteFor } from '../../participation/utils/fixtures'
import { Button } from '../../ui/Button'
import { ErrorState } from '../../ui/ErrorState'
import { Panel } from '../../ui/Panel'
import { BidHistory } from '../BidHistory'
import {
  accepted,
  bidProps,
  blocked,
  deadline,
  deadlineRejection,
  decided,
  extended,
  invalidDelivery,
  leading,
  metrics,
  participant,
  pending,
  raised,
  rejected,
  soldAfterRaise,
} from '../utils/fixtures'
import type { BidState, BidRequest, BidDecision } from '../utils/types'
import { LiveLot, type LiveLotProps } from './LiveLot'
import styles from './LiveLot.module.scss'

function ReadExample(props: LiveLotProps) {
  const [hasLoaded, setLoaded] = useState(false)

  if (hasLoaded) {
    return <LiveLot {...props} />
  }

  return (
    <ErrorState
      title="Не удалось загрузить торги"
      message="Проверьте подключение и попробуйте ещё раз"
      onRetry={() => setLoaded(true)}
    />
  )
}

function Recovery(props: LiveLotProps) {
  const [isStale, setStale] = useState(true)

  return (
    <div className={styles.demo}>
      <LiveLot {...props} isStale={isStale} />
      {isStale && (
        <Button variant="secondary" onClick={() => setStale(false)}>
          Получить свежие данные
        </Button>
      )}
    </div>
  )
}

function ExtensionExample(props: LiveLotProps) {
  const [stage, setStage] = useState<'waiting' | 'extended' | 'verified'>(
    'waiting',
  )

  const hasExtended = stage !== 'waiting'

  return (
    <div className={styles.demo}>
      <LiveLot
        {...props}
        live={hasExtended ? extended : props.live}
        hasExtended={hasExtended}
        participation={
          stage === 'verified' && props.participation
            ? {
                ...props.participation,
                live: extended,
                serverNow: new Date(props.nowMs).toISOString(),
              }
            : props.participation
        }
      />
      {stage === 'waiting' && (
        <Button variant="secondary" onClick={() => setStage('extended')}>
          Получить продление
        </Button>
      )}
      {stage === 'extended' && (
        <Button variant="secondary" onClick={() => setStage('verified')}>
          Получить статус участия
        </Button>
      )}
    </div>
  )
}

function WithHistory(props: LiveLotProps) {
  return (
    <div className={styles.demo}>
      <LiveLot {...props} />
      {props.bid.status === 'decided' && (
        <BidHistory
          decisions={[props.bid.decision]}
          timeZone={props.timeZone}
        />
      )}
    </div>
  )
}

function BidExample(props: LiveLotProps) {
  const [request, setRequest] = useState<BidRequest>()
  const [history, setHistory] = useState<BidDecision[]>([])
  const latest = history[0]
  const live = latest
    ? {
        ...raised,
        currentPriceMinor: latest.amountMinor,
        nextBidMinor: latest.amountMinor + props.lot.bidStepMinor,
        lotVersion: latest.lotVersion,
      }
    : props.live

  const participation = latest
    ? {
        ...leading,
        live,
        latestBidRequestId: latest.id,
        serverNow: latest.decidedAt,
      }
    : props.participation

  let bid: BidState = { status: 'ready' }

  if (request) {
    bid = { status: 'sent', request }
  } else if (latest) {
    bid = decided(latest)
  }

  function receiveDecision() {
    if (!request) {
      return
    }

    setHistory([
      {
        ...accepted,
        id: request.bidRequestId,
        amountMinor: request.intent.amountMinor,
        lotVersion: live.lotVersion + 1,
      },
      ...history,
    ])
    setRequest(undefined)
  }

  return (
    <div className={styles.demo}>
      <LiveLot
        {...props}
        bid={bid}
        participation={participation}
        live={live}
        nowMs={latest ? Date.parse(latest.decidedAt) : props.nowMs}
        onSubmit={(intent) => {
          props.onSubmit(intent)
          setRequest({
            lotId: props.lot.id,
            bidRequestId:
              '61172849-9547-4617-9289-' +
              String(history.length + 1).padStart(12, '0'),
            intent,
          })
        }}
      />
      {request && (
        <Button variant="secondary" onClick={receiveDecision}>
          Получить решение
        </Button>
      )}
      <BidHistory decisions={history} timeZone={props.timeZone} />
    </div>
  )
}

const meta = {
  title: 'Live/LiveLot',
  component: LiveLot,
  decorators: [section],
  args: {
    ...bidProps,
    timeZone: auction.timeZone,
    extensionWindowSeconds: metrics.extensionWindowSeconds,
    pause: null,
    onSubmit: fn(),
    onRetry: fn(),
    onChooseDelivery: fn(),
  },
} satisfies Meta<typeof LiveLot>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const ChoosingDelivery: Story = {
  args: {
    participation: { ...participant, actions: ['choose_delivery'] },
    quote: null,
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Следующая ставка')).toBeVisible()
    await expect(canvas.getByText(/4\s400/)).toBeVisible()
    await expect(
      canvas.getByRole('button', { name: 'Выбрать пункт выдачи' }),
    ).toBeEnabled()
    await expect(canvas.queryByRole('button', { name: /Поставить/ })).toBeNull()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const AwaitingBidDecision: Story = {
  args: { live: raised, bid: { status: 'sent', request: pending } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Следующая ставка')).toBeVisible()
    await expect(canvas.getByText(/4\s600/)).toBeVisible()
    await expect(
      canvas.getByRole('group', { name: 'Ваша ставка' }),
    ).toHaveTextContent(/4\s400/)
    await expect(canvas.queryByRole('button')).toBeNull()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const Loading: Story = {
  render: () => <Panel role="status">Загружаем данные торгов</Panel>,
}
export const Error: Story = {
  render: (args) => <ReadExample {...args} />,
}
export const Retry: Story = {
  render: (args) => <ReadExample {...args} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Повторить/ }))
    await expect(
      canvas.getByRole('button', { name: /Поставить/ }),
    ).toBeEnabled()
  },
}
export const Interactive: Story = { render: (args) => <BidExample {...args} /> }
export const Bid: Story = {
  render: (args) => <BidExample {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Поставить/ }))
    const dialog = within(canvas.getByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: /Подтвердить/ }))
    await expect(args.onSubmit).toHaveBeenCalledWith(pending.intent)
    await waitFor(() =>
      expect(canvas.getByText('Ставка отправлена')).toBeVisible(),
    )
    await expect(
      canvas.getByRole('group', { name: 'Ваша ставка' }),
    ).toHaveFocus()
    await expect(canvas.queryByRole('listitem')).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Получить решение' }),
    )
    await expect(canvas.getByText('Вы лидируете')).toBeVisible()
    await waitFor(() =>
      expect(canvas.getByText('Ставка принята')).toBeVisible(),
    )
    await expect(canvas.getByRole('listitem')).toHaveTextContent('Принята')
  },
}
export const Leading: Story = {
  args: { participation: leading, live: raised },
}
export const Outbid: Story = {
  args: {
    participation: {
      ...participant,
      myStatus: 'outbid',
      lockedDelivery: leading.lockedDelivery,
    },
  },
}
export const SwitchingLots: Story = {
  args: {
    lot: { ...bidProps.lot, ...lots[0] },
    live: raised,
    participation: leading,
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Загружаем данные лота',
    )
    await expect(canvas.queryByText(args.lot.title)).toBeNull()
    await expect(canvas.queryByText('Вы лидируете')).toBeNull()
    await expect(canvas.queryByRole('timer')).toBeNull()
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}
export const DecisionBeforeSnapshot: Story = {
  args: {
    bid: decided(accepted),
    participation: {
      ...participant,
      myStatus: 'outbid',
      lockedDelivery: leading.lockedDelivery,
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByText('Ставка принята')).toBeVisible(),
    )
    await expect(canvas.queryByText('Вашу ставку перебили')).toBeNull()
    await expect(canvas.queryByText('Следующая ставка')).toBeNull()
    await expect(canvas.getByRole('button')).toBeDisabled()
  },
}
export const LongTitle: Story = {
  args: { lot: { ...bidProps.lot, thumbnailUrl: null, title: longTitle } },
}
export const Disconnected: Story = {
  args: { isStale: true },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('timer')).toHaveTextContent('—')
    await expect(canvas.queryByText('Следующая ставка')).toBeNull()
    await expect(canvas.getByRole('button')).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const Reconnected: Story = {
  render: (args) => <Recovery {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    await waitFor(() =>
      expect(canvas.getByText(/Связь с аукционом/)).toBeVisible(),
    )
    await expect(canvas.queryByText('Ставка отклонена')).toBeNull()
    await expect(
      canvas.getByRole('button', { name: 'Ставки недоступны' }),
    ).toBeDisabled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Получить свежие данные' }),
    )
    await expect(canvas.queryByText(/Связь с аукционом/)).toBeNull()
    await expect(canvas.getByText('Следующая ставка')).toBeVisible()
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(
      canvas.getByRole('button', { name: /Поставить/ }),
    ).toBeEnabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

const refreshedAt = '2026-12-27T16:03:05.000Z'

export const ReconnectedAfterDeliveryRenewal: Story = {
  ...Reconnected,
  args: {
    bid: invalidDelivery,
    quote: quoteFor(options[1]),
    nowMs: Date.parse(refreshedAt),
    participation: {
      ...participant,
      latestBidRequestId: invalidDelivery.decision.id,
      serverNow: refreshedAt,
    },
  },
}

export const ReconnectedAfterAccessRestored: Story = {
  ...Reconnected,
  args: {
    bid: blocked,
    nowMs: Date.parse(refreshedAt),
    participation: {
      ...participant,
      latestBidRequestId: blocked.decision.id,
      serverNow: refreshedAt,
    },
  },
}

export const DisconnectedWhileBlocked: Story = {
  args: { bid: blocked, isStale: true, nowMs: Date.parse(refreshedAt) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Участие в торгах за этот лот ограничено',
    )
    await waitFor(() => expect(canvas.getByRole('alert')).toBeVisible())
    await expect(canvas.getByRole('button')).toBeDisabled()
  },
}
export const Paused: Story = {
  args: {
    pause: {
      publicReason: 'A system outage interrupted bidding.',
      resumeAt: null,
    },
  },
  play: async ({ canvas, args }) => {
    await waitFor(() =>
      expect(
        canvas.getByText('Время продолжения пока неизвестно'),
      ).toBeVisible(),
    )
    await expect(canvas.getByRole('button')).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const ResumeScheduled: Story = {
  args: {
    pause: {
      publicReason: 'A system outage interrupted bidding.',
      resumeAt: '2026-12-27T16:30:00Z',
    },
  },
}
export const WaitingForEditor: Story = {
  args: {
    pause: {
      publicReason: 'A system outage interrupted bidding.',
      resumeAt: '2026-12-27T16:03:00Z',
    },
  },
  play: async ({ canvas, args }) => {
    await waitFor(() => expect(canvas.getByText(/19:03/)).toBeVisible())
    await expect(canvas.queryByRole('timer')).toBeNull()
    await expect(canvas.getByRole('button')).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}
export const ConfirmingResult: Story = {
  args: { nowMs: deadline },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('timer')).toHaveTextContent('00:00')
    await expect(canvas.getByRole('status')).toHaveTextContent('Ожидаем итог')
    await expect(canvas.queryByText('Ставки закрыты')).toBeNull()
    await expect(canvas.getByRole('button')).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const ServerDeadlineBeforeTimer: Story = {
  args: {
    nowMs: deadline - 500,
    bid: decided(deadlineRejection),
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Время для ставки истекло',
    )
    await expect(canvas.getByRole('timer')).toHaveTextContent('00:00')
    await expect(canvas.getByRole('status')).toHaveTextContent('Ожидаем итог')
    await expect(canvas.queryByText('Идут торги')).toBeNull()
    await expect(canvas.getByRole('button')).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const DeadlineForAnotherLot: Story = {
  args: {
    nowMs: deadline - 500,
    bid: decided({ ...deadlineRejection, lotId: lots[0]!.id }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('timer')).toHaveTextContent('00:01')
    await expect(canvas.queryByText('Ожидаем итог')).toBeNull()
    await expect(canvas.queryByRole('alert')).toBeNull()
  },
}

export const ExtensionAfterZero: Story = {
  args: { nowMs: deadline },
  render: (args) => <ExtensionExample {...args} />,
  play: async ({ canvas, args, userEvent }) => {
    const action = within(canvas.getByRole('group', { name: 'Ваша ставка' }))

    await expect(canvas.getByText(/4\s200/)).toBeVisible()
    await expect(canvas.getByText('Ожидаем итог')).toBeVisible()
    await expect(canvas.queryByText('Следующая ставка')).toBeNull()
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(action.getByRole('button')).toBeDisabled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Получить продление' }),
    )
    await expect(canvas.getByRole('timer')).toHaveTextContent('00:15')
    await expect(canvas.getByText(/4\s400/)).toBeVisible()
    await expect(canvas.getByText('Следующая ставка')).toBeVisible()
    await expect(canvas.getByText(/4\s600/)).toBeVisible()
    await expect(canvas.getByText('Время торгов продлено')).toBeVisible()
    await expect(canvas.queryByText('Ожидаем итог')).toBeNull()
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(
      action.getByRole('button', { name: 'Проверяем участие' }),
    ).toBeDisabled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Получить статус участия' }),
    )
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(
      action.getByRole('button', { name: /Поставить 4\s600/ }),
    ).toBeEnabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const ExtensionAfterAccessRestored: Story = {
  ...ExtensionAfterZero,
  args: { ...ReconnectedAfterAccessRestored.args, nowMs: deadline },
}

export const ClosureBeforeSnapshot: Story = {
  args: {
    nowMs: deadline - 500,
    bid: decided({
      ...deadlineRejection,
      reason: 'LOT_NOT_OPEN',
      lotVersion: sold.lotVersion,
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Лот не открыт для ставок',
    )
    await expect(canvas.queryByText('Идут торги')).toBeNull()
    await expect(canvas.getByRole('timer')).toHaveTextContent('—')
    await expect(canvas.getByRole('button')).toBeDisabled()
  },
}

export const Closed: Story = {
  args: { live: sold, nowMs: deadline },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Ставки закрыты')).toBeVisible()
    await expect(canvas.queryByText('Следующая ставка')).toBeNull()
    await expect(canvas.queryByText('Ожидаем итог')).toBeNull()
    await expect(canvas.getByRole('button')).toBeDisabled()
  },
}

export const ClosedAfterPriceChange: Story = {
  args: { live: soldAfterRaise, nowMs: deadline, bid: decided(rejected) },
  render: (args) => <WithHistory {...args} />,
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Ставки закрыты')).toBeVisible()
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(canvas.getByRole('listitem')).toHaveTextContent('Отклонена')
    const reason =
      args.bid.status === 'decided' && args.bid.decision.outcome === 'rejected'
        ? args.bid.decision.reason
        : null

    await expect(canvas.getByRole('listitem')).toHaveTextContent(
      reason === 'PRICE_CHANGED'
        ? 'Цена изменилась'
        : 'Расчёт доставки был недействителен',
    )
    await expect(
      canvas.queryByText(/следующей ставки|обновите расчёт/),
    ).toBeNull()
    await expect(canvas.getByRole('button')).toBeDisabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
    await expect(args.onChooseDelivery).not.toHaveBeenCalled()
  },
}

export const ClosedAfterInvalidDelivery: Story = {
  ...ClosedAfterPriceChange,
  args: { live: sold, nowMs: deadline, bid: invalidDelivery },
}

export const FirstBid: Story = {
  args: {
    live: opened,
    participation: { ...participant, live: opened },
  },
}

const earlyRejection = {
  ...rejected,
  reason: 'LOT_NOT_OPEN',
  amountMinor: bidProps.lot.startPriceMinor,
  lotVersion: scheduled.lotVersion,
  decidedAt: '2026-12-27T16:02:59.000Z',
} satisfies BidDecision

export const OpenedAfterRejection: Story = {
  args: {
    live: opened,
    bid: decided(earlyRejection),
    participation: {
      ...participant,
      live: opened,
      latestBidRequestId: earlyRejection.id,
    },
  },
  render: (args) => <WithHistory {...args} />,
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Идут торги')).toBeVisible()
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(canvas.getByRole('listitem')).toHaveTextContent('Отклонена')
    await expect(
      canvas.getByRole('button', { name: /Поставить 3\s000/ }),
    ).toBeEnabled()
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const OpenedAfterPause: Story = {
  ...OpenedAfterRejection,
  args: {
    ...OpenedAfterRejection.args,
    bid: decided({ ...earlyRejection, reason: 'AUCTION_PAUSED' }),
  },
}
