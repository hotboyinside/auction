import type { MouseEventHandler } from 'react'
import { lotOutcomeStatuses } from '@auction/api-client/lot-statuses'
import { Badge } from '../../ui/Badge'
import { Money } from '../../ui/Money'
import { LotPhoto } from '../LotPhoto'
import { FavoriteButton, type FavoriteButtonProps } from '../FavoriteButton'
import {
  lotNumber,
  lotStatus,
  observedPrice,
  PublicReason,
} from '../utils/presentation'
import type { LotSummary, LotLiveState } from '../utils/types'
import styles from './LotCard.module.scss'

export type LotCardProps = {
  lot: LotSummary
  live?: LotLiveState
  onClick?: MouseEventHandler<HTMLAnchorElement>
} & (
  | { layout?: 'card'; favorite?: Omit<FavoriteButtonProps, 'title'> }
  | { layout: 'row'; favorite?: never }
)

function resolveLotSnapshot(lot: LotSummary, live?: LotLiveState) {
  if (!live || live.lotId !== lot.id) {
    return
  }

  // Снимок может дополнить итог из каталога ценой или причиной, но не изменить его.
  const isFinal = lotOutcomeStatuses.some((status) => status === lot.status)

  if (isFinal && live.status !== lot.status) {
    return
  }

  return live
}

export function LotCard({
  lot,
  live,
  favorite,
  onClick,
  layout = 'card',
}: LotCardProps) {
  const snapshot = resolveLotSnapshot(lot, live)
  const status = lotStatus(snapshot ?? lot)
  const price = observedPrice(snapshot) ?? {
    label: 'Стартовая цена',
    amountMinor: lot.startPriceMinor,
  }

  const reason = snapshot?.status === 'cancelled' && snapshot.outcome
  const number = lotNumber(lot.position)

  return (
    <div className={styles.item} data-layout={layout}>
      <a className={styles.card} href={lot.publicUrl} onClick={onClick}>
        <LotPhoto className={styles.cover} src={lot.thumbnailUrl} alt="" />
        <div className={styles.caption}>
          <div className={styles.identity}>
            <span className={styles.number}>
              <span className={styles.prefix}>Лот </span>
              {number}
            </span>
            <h3>{lot.title}</h3>
            {reason && (
              <span className={styles.label}>
                <PublicReason {...reason} />
              </span>
            )}
          </div>
          <div className={styles.summary}>
            <div className={styles.price}>
              <span className={styles.label}>{price.label}</span>
              <Money amountMinor={price.amountMinor} />
            </div>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
        </div>
      </a>
      {favorite && (
        <div className={styles.favorite}>
          <FavoriteButton
            {...favorite}
            title={'Лот ' + number + ' · ' + lot.title}
          />
        </div>
      )}
    </div>
  )
}
