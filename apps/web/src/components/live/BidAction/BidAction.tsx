'use client'

import { areBidAmountsValid } from '@auction/api-client/validation'
import { useState, useRef, useLayoutEffect } from 'react'
import { lotNumber } from '../../catalog/utils/presentation'
import type { Lot, LotLiveState } from '../../catalog/utils/types'
import type { DeliveryQuote } from '../../participation/utils/types'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { Money } from '../../ui/Money'
import {
  hasCurrentParticipation,
  rejectionMessages,
  remainingSeconds,
} from '../utils/presentation'
import type {
  BidIntent,
  BidRequest,
  BidState,
  Participation,
} from '../utils/types'
import styles from './BidAction.module.scss'

export type BidActionProps = {
  lot: Pick<Lot, 'id' | 'position' | 'title' | 'bidStepMinor'>
  live: LotLiveState
  participation: Participation | null
  quote: DeliveryQuote | null
  bid: BidState
  nowMs: number
  isStale: boolean
  onSubmit: (intent: BidIntent) => void
  onRetry: (request: BidRequest) => void
  onChooseDelivery: () => void
}

type ConfirmationProps = Pick<BidActionProps, 'lot' | 'onSubmit'> & {
  quote: DeliveryQuote
  amountMinor: number
  isLeading: boolean
}

function Confirmation({
  lot,
  quote,
  amountMinor,
  isLeading,
  onSubmit,
}: ConfirmationProps) {
  const [isOpen, setOpen] = useState(false)
  const { priceMinor, pickupPoint } = quote
  const total = amountMinor + priceMinor

  function confirm() {
    setOpen(false)
    onSubmit({ amountMinor, deliveryQuoteId: quote.id })
  }

  return (
    <>
      <Button className={styles.bid} onClick={() => setOpen(true)}>
        {isLeading ? 'Повысить до' : 'Поставить'}{' '}
        <Money amountMinor={amountMinor} />
      </Button>
      <small>
        При победе с доставкой <Money amountMinor={total} />
      </small>
      <Dialog
        isOpen={isOpen}
        title="Подтвердите ставку"
        onClose={() => setOpen(false)}
      >
        <div>
          Лот {lotNumber(lot.position)} · {lot.title}
        </div>
        <dl className={styles.summary}>
          <div>
            <dt>Ваша ставка</dt>
            <dd>
              <Money amountMinor={amountMinor} />
            </dd>
          </div>
          <div>
            <dt>Доставка в ПВЗ</dt>
            <dd>
              <Money amountMinor={priceMinor} />
            </dd>
          </div>
          <div>
            <dt>К оплате при победе</dt>
            <dd>
              <Money amountMinor={total} />
            </dd>
          </div>
        </dl>
        <div>
          {pickupPoint.city}, {pickupPoint.address}
          {quote.status === 'quoted' && (
            <p>
              Если ставка будет принята, изменить пункт выдачи и стоимость
              доставки уже не получится
            </p>
          )}
        </div>
        <div className={styles.controls}>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Отмена
          </Button>
          <Button onClick={confirm}>
            Подтвердить <Money amountMinor={amountMinor} />
          </Button>
        </div>
      </Dialog>
    </>
  )
}

function NextBid(props: BidActionProps & { hasRejection: boolean }) {
  const {
    bid,
    live,
    lot,
    participation,
    nowMs,
    isStale,
    onSubmit,
    onChooseDelivery,
  } = props

  const amountMinor = live.nextBidMinor
  const seconds = remainingSeconds(live, nowMs, bid)

  if (isStale || !seconds || amountMinor === null) {
    return <Button disabled>Ставки недоступны</Button>
  }

  if (!hasCurrentParticipation(participation, live, bid)) {
    if (props.hasRejection) {
      return <Button disabled>Ставки недоступны</Button>
    }

    return <Button disabled>Проверяем участие</Button>
  }

  const quote = participation.lockedDelivery ?? props.quote
  // ПВЗ может стать недоступным до истечения срока расчёта.
  const isRejectedQuote =
    bid.status === 'decided' &&
    bid.decision.outcome === 'rejected' &&
    bid.decision.reason === 'DELIVERY_QUOTE_INVALID' &&
    bid.deliveryQuoteId === quote?.id

  const isExpired =
    quote?.status === 'quoted' &&
    !(quote.expiresAt && nowMs < Date.parse(quote.expiresAt))

  if (
    !quote ||
    quote.lotId !== lot.id ||
    isRejectedQuote ||
    isExpired ||
    !participation.actions.includes('bid')
  ) {
    if (
      !participation.lockedDelivery &&
      participation.actions.includes('choose_delivery')
    ) {
      return (
        <Button variant="secondary" onClick={() => onChooseDelivery()}>
          {isExpired || isRejectedQuote
            ? 'Обновить расчёт доставки'
            : 'Выбрать пункт выдачи'}
        </Button>
      )
    }

    return <Button disabled>Участие недоступно</Button>
  }

  if (
    !areBidAmountsValid({
      amountMinor,
      bidStepMinor: lot.bidStepMinor,
      deliveryPriceMinor: quote.priceMinor,
    })
  ) {
    return (
      <Alert tone="danger">
        Превышен предел суммы ставки или доставки. Подтвердить условия нельзя
      </Alert>
    )
  }

  // Любая смена суммы, ПВЗ или лота сбрасывает открытое подтверждение.
  return (
    <Confirmation
      key={[lot.id, amountMinor, quote.id, quote.priceMinor].join(':')}
      lot={lot}
      amountMinor={amountMinor}
      quote={quote}
      isLeading={participation.myStatus === 'leading'}
      onSubmit={onSubmit}
    />
  )
}

export function BidAction(props: BidActionProps) {
  const region = useRef<HTMLDivElement>(null)
  const hadDialogFocus = useRef(false)

  // Если обновление удалило кнопку-инициатор, возвращаем фокус к следующему действию.
  useLayoutEffect(() => {
    const node = region.current

    if (
      !node ||
      !hadDialogFocus.current ||
      node.querySelector('dialog[open]')
    ) {
      return
    }

    hadDialogFocus.current = false

    if (document.activeElement === document.body) {
      const target = node.querySelector<HTMLButtonElement>(
        ':scope > button:enabled',
      )

      if (target) {
        target.focus()
      } else {
        node.focus()
      }
    }
  })

  return (
    <div
      className={styles.action}
      ref={region}
      tabIndex={-1}
      role="group"
      aria-label="Ваша ставка"
      onFocusCapture={(event) => {
        if (event.target.closest('dialog')) {
          hadDialogFocus.current = true
        }
      }}
    >
      <BidContent {...props} />
    </div>
  )
}

// Исправленный отказ остаётся в истории, но подсказка о нём уже не актуальна.
function hasResolvedRejection({
  bid,
  participation,
  live,
  quote,
}: BidActionProps) {
  if (bid.status !== 'decided' || bid.decision.outcome !== 'rejected') {
    return false
  }

  switch (bid.decision.reason) {
    case 'LOT_NOT_OPEN':
    case 'AUCTION_PAUSED':
    case 'BID_DEADLINE_PASSED':
      return live.status === 'open' && live.lotVersion > bid.decision.lotVersion
    case 'BIDDER_BLOCKED':
      // Новая цена требует свежего допуска для ставки, но не отменяет снятие ограничения.
      return (
        participation?.lotId === live.lotId &&
        participation.live.lotId === live.lotId &&
        participation.live.lotVersion >= bid.decision.lotVersion &&
        participation.latestBidRequestId === bid.decision.id &&
        (participation.actions.includes('bid') ||
          participation.actions.includes('choose_delivery'))
      )
    case 'DELIVERY_QUOTE_INVALID': {
      const delivery = participation?.lockedDelivery ?? quote

      return (
        delivery?.lotId === live.lotId && delivery.id !== bid.deliveryQuoteId
      )
    }

    case 'PRICE_CHANGED':
    case 'SELLER_CANNOT_BID':
      return false
  }
}

function BidContent(props: BidActionProps) {
  const { bid, onRetry, isStale, lot } = props

  if (
    props.live.lotId !== lot.id ||
    ('request' in bid && bid.request.lotId !== lot.id) ||
    ('decision' in bid && bid.decision.lotId !== lot.id)
  ) {
    return <Button disabled>Проверяем участие</Button>
  }

  if ('request' in bid) {
    const isUnknown = bid.status === 'unknown'
    const title =
      bid.status === 'sent' ? 'Ставка отправлена' : 'Проверяем ставку'

    return (
      <>
        <Alert tone="warning" title={title}>
          <div>
            <Money amountMinor={bid.request.intent.amountMinor} /> · Решения
            пока нет
          </div>
        </Alert>
        {isUnknown && (
          <Button
            variant="secondary"
            disabled={isStale}
            onClick={() => onRetry(bid.request)}
          >
            Повторить ту же заявку
          </Button>
        )}
      </>
    )
  }

  const decision = bid.status === 'decided' ? bid.decision : null
  const rejectionMessage =
    decision?.outcome === 'rejected' &&
    !props.live.outcome &&
    !hasResolvedRejection(props)
      ? rejectionMessages[decision.reason]
      : null

  return (
    <>
      {decision?.outcome === 'accepted' && (
        <Alert tone="success" title="Ставка принята">
          <div>
            <Money amountMinor={decision.amountMinor} /> · Пункт и стоимость
            доставки зафиксированы
          </div>
        </Alert>
      )}
      {rejectionMessage && (
        <Alert tone="danger" title="Ставка отклонена">
          {rejectionMessage}
        </Alert>
      )}
      <NextBid {...props} hasRejection={rejectionMessage !== null} />
    </>
  )
}
