import type { Auction, LotLiveState } from './types'

export function lotNumber(position: number) {
  return '№ ' + String(position).padStart(2, '0')
}

export function PublicReason({
  publicReasonCode,
  publicReason,
}: Pick<Auction, 'publicReasonCode' | 'publicReason'>) {
  switch (publicReasonCode) {
    case 'lot_withdrawn':
      return <>Лот снят с торгов.</>
    case 'all_lots_withdrawn':
      return <>Все лоты сняты с торгов.</>
    default:
      return publicReason ? <span lang="en">{publicReason}</span> : null
  }
}

export function lotStatus({
  status,
  outcome,
}: Pick<LotLiveState, 'status'> & Partial<Pick<LotLiveState, 'outcome'>>) {
  switch (status) {
    case 'scheduled':
      return { label: 'В очереди', tone: 'neutral' } as const
    case 'open':
      return { label: 'Идут торги', tone: 'success' } as const
    case 'suspended':
      return { label: 'Пауза', tone: 'warning' } as const
    case 'sold':
      return { label: 'Продан', tone: 'neutral' } as const
    case 'unsold':
      return { label: 'Не продан', tone: 'neutral' } as const
    case 'cancelled':
      return {
        label:
          outcome?.publicReasonCode === 'lot_withdrawn' ||
          outcome?.publicReasonCode === 'all_lots_withdrawn'
            ? 'Снят'
            : 'Отменён',
        tone: 'warning',
      } as const
  }
}

export function observedPrice(live: LotLiveState | undefined) {
  if (live?.status === 'sold' && live.outcome?.finalPriceMinor != null) {
    return { label: 'Итоговая цена', amountMinor: live.outcome.finalPriceMinor }
  }

  if (
    (live?.status === 'open' || live?.status === 'suspended') &&
    live.currentPriceMinor !== null
  ) {
    return { label: 'Текущая ставка', amountMinor: live.currentPriceMinor }
  }

  return null
}
