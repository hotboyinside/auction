'use client'

import { AuctionConnectionNotice } from '../../AuctionConnectionNotice'
import { LotPhoto } from '../../catalog/LotPhoto'
import { lotNumber, PublicReason } from '../../catalog/utils/presentation'
import type { LotSummary } from '../../catalog/utils/types'
import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { DateTime } from '../../ui/DateTime'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import { BidAction, type BidActionProps } from '../BidAction'
import { LotMetrics, type LotMetricsProps } from '../LotMetrics'
import {
  hasCurrentParticipation,
  remainingSeconds,
} from '../utils/presentation'
import type { Pause } from '../utils/types'
import styles from './LiveLot.module.scss'

export type LiveLotProps = BidActionProps &
  Pick<
    LotMetricsProps,
    'timeZone' | 'extensionWindowSeconds' | 'hasExtended'
  > & {
    lot: Pick<LotSummary, 'auctionId' | 'startPriceMinor' | 'thumbnailUrl'>
    pause: Pause | null
  }

function lotBadge({
  bid,
  live,
  pause,
  isStale,
  nowMs,
  participation,
}: LiveLotProps) {
  if (isStale) {
    return <Badge tone="warning">Нет связи</Badge>
  }

  if (pause || live.status === 'suspended') {
    return <Badge tone="warning">Пауза</Badge>
  }

  if (live.outcome) {
    return <Badge>Ставки закрыты</Badge>
  }

  // На нуле ждём ответ сервера. Статус ожидания объявляет таймер.
  if (!remainingSeconds(live, nowMs, bid)) {
    return null
  }

  if (hasCurrentParticipation(participation, live, bid)) {
    if (participation.myStatus === 'leading') {
      return <Badge tone="success">Вы лидируете</Badge>
    }

    if (participation.myStatus === 'outbid') {
      return <Badge tone="warning">Вашу ставку перебили</Badge>
    }
  }

  return <Badge>Идут торги</Badge>
}

export function LiveLot(props: LiveLotProps) {
  const {
    lot,
    live,
    pause,
    timeZone,
    isStale,
    nowMs,
    hasExtended,
    extensionWindowSeconds,
  } = props

  if (lot.id !== live.lotId) {
    return (
      <Panel>
        <AuctionConnectionNotice auctionId={lot.auctionId} isStale={isStale} />
        <span role="status">Загружаем данные лота</span>
      </Panel>
    )
  }

  const isPaused = Boolean(pause) || live.status === 'suspended'
  const badge = lotBadge(props)

  return (
    <Panel className={styles.lot}>
      <div className={styles.identity}>
        <LotPhoto className={styles.photo} src={lot.thumbnailUrl} alt="" />
        <div className={styles.status}>
          <span>Лот {lotNumber(lot.position)}</span>
          {badge && <span role="status">{badge}</span>}
        </div>
        <h2>{lot.title}</h2>
        <span className={styles.step}>
          Шаг ставки <Money amountMinor={lot.bidStepMinor} />
        </span>
      </div>
      <AuctionConnectionNotice auctionId={lot.auctionId} isStale={isStale} />
      {isPaused ? (
        <Alert tone="warning" title="Торги приостановлены">
          {pause && <PublicReason {...pause} />}
          <div>
            {pause?.resumeAt ? (
              <>
                Плановое продолжение ·{' '}
                <DateTime value={pause.resumeAt} timeZone={timeZone} />
              </>
            ) : (
              'Время продолжения пока неизвестно'
            )}
          </div>
          Следующий лот откроет редактор
        </Alert>
      ) : (
        <LotMetrics
          live={live}
          bid={props.bid}
          startPriceMinor={lot.startPriceMinor}
          timeZone={timeZone}
          nowMs={nowMs}
          extensionWindowSeconds={extensionWindowSeconds}
          isStale={isStale}
          hasExtended={hasExtended}
        />
      )}
      <BidAction
        {...props}
        live={isPaused ? { ...live, status: 'suspended' } : live}
      />
    </Panel>
  )
}
