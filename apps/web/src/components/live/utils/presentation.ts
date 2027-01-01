import type { LotLiveState } from '../../catalog/utils/types'
import { secondsUntil } from '../../participation/utils/secondsUntil'
import type { BidDecision, BidState, Participation } from './types'

export const rejectionReasons = {
  PRICE_CHANGED: 'Цена изменилась',
  LOT_NOT_OPEN: 'Лот не был открыт для ставок',
  BID_DEADLINE_PASSED: 'Время для ставки истекло',
  AUCTION_PAUSED: 'Редактор приостановил торги',
  BIDDER_BLOCKED: 'На момент ставки участие было ограничено',
  DELIVERY_QUOTE_INVALID: 'Расчёт доставки был недействителен',
  SELLER_CANNOT_BID: 'Продавец не может делать ставки на свой лот',
} satisfies Record<
  Extract<BidDecision, { outcome: 'rejected' }>['reason'],
  string
>

// В истории остаётся причина отказа без инструкций для следующей ставки.
export const rejectionMessages = {
  ...rejectionReasons,
  PRICE_CHANGED: 'Цена изменилась. Проверьте сумму следующей ставки',
  LOT_NOT_OPEN: 'Лот не открыт для ставок',
  BIDDER_BLOCKED:
    'Участие в торгах за этот лот ограничено. Обратитесь в поддержку',
  DELIVERY_QUOTE_INVALID: 'Проверьте пункт выдачи и обновите расчёт доставки',
}

export function remainingSeconds(
  live: LotLiveState,
  nowMs: number,
  bid?: BidState,
) {
  if (live.status !== 'open' || !live.endsAt || !live.hardEndsAt) {
    return null
  }

  // Решение сервера может опередить локальный отсчёт и публичный снимок.
  if (
    bid?.status === 'decided' &&
    bid.decision.outcome === 'rejected' &&
    bid.decision.lotId === live.lotId &&
    bid.decision.lotVersion >= live.lotVersion
  ) {
    switch (bid.decision.reason) {
      case 'BID_DEADLINE_PASSED':
        return 0
      case 'LOT_NOT_OPEN':
      case 'AUCTION_PAUSED':
        return null
    }
  }

  const seconds = secondsUntil(nowMs, Date.parse(live.endsAt))

  return Number.isFinite(seconds) ? seconds : null
}

export function clockTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value))
}

export function matchesLot(
  participation: Participation | null,
  live: LotLiveState,
): participation is Participation {
  return (
    participation?.lotId === live.lotId &&
    participation.live.lotId === live.lotId &&
    participation.live.lotVersion === live.lotVersion &&
    participation.live.status === live.status
  )
}

export function hasCurrentParticipation(
  participation: Participation | null,
  live: LotLiveState,
  bid: BidState,
): participation is Participation {
  if (!matchesLot(participation, live)) {
    return false
  }

  if (bid.status !== 'decided') {
    return true
  }

  const { decision } = bid

  if (decision.lotId !== live.lotId || decision.lotVersion > live.lotVersion) {
    return false
  }

  if (decision.outcome === 'accepted') {
    return true
  }

  switch (decision.reason) {
    case 'BIDDER_BLOCKED':
      // Ограничение допуска может измениться без смены публичной версии.
      return participation.latestBidRequestId === decision.id
    case 'SELLER_CANNOT_BID':
      return false
    case 'AUCTION_PAUSED':
    case 'LOT_NOT_OPEN':
    case 'BID_DEADLINE_PASSED':
      return live.lotVersion > decision.lotVersion
    case 'PRICE_CHANGED':
    case 'DELIVERY_QUOTE_INVALID':
      return true
  }
}
