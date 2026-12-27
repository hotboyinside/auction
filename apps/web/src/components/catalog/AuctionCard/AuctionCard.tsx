import { Badge } from '../../ui/Badge'
import { DateTime } from '../../ui/DateTime'
import { Panel } from '../../ui/Panel'
import { PublicReason } from '../utils/presentation'
import type { Auction, AuctionSummary } from '../utils/types'
import { FavoriteButton, type FavoriteButtonProps } from '../FavoriteButton'
import styles from './AuctionCard.module.scss'

const states = {
  scheduled: { label: 'Предстоящий аукцион', tone: 'neutral' },
  live: { label: 'Идут торги', tone: 'success' },
  paused: { label: 'Торги на паузе', tone: 'warning' },
  completed: { label: 'Аукцион завершён', tone: 'neutral' },
  cancelled: { label: 'Аукцион отменён', tone: 'warning' },
} as const

export type AuctionCardProps = {
  auction: AuctionSummary | Auction
  favorite?: Omit<FavoriteButtonProps, 'title'>
  isDetail?: boolean
}

export function AuctionCard({ auction, favorite, isDetail }: AuctionCardProps) {
  const state = states[auction.status]
  const detail = 'rules' in auction ? auction : null
  const rules = detail?.rules
  const isCancelled = auction.status === 'cancelled'
  const isPaused = auction.status === 'paused'
  const Heading = isDetail ? 'h1' : 'h2'

  return (
    <Panel className={styles.panel}>
      <div className={styles.heading}>
        <Badge tone={state.tone}>{state.label}</Badge>
        {favorite && <FavoriteButton {...favorite} title={auction.title} />}
      </div>
      <Heading className={styles.title}>
        {isDetail ? (
          auction.title
        ) : (
          <a href={auction.publicUrl}>{auction.title}</a>
        )}
      </Heading>
      {isCancelled && detail && (
        <div>
          <PublicReason {...detail} />
        </div>
      )}
      {!isCancelled && (
        <div className={styles.time}>
          {isPaused ? (
            <ResumeTime auction={detail} />
          ) : (
            <>
              <span>Начало</span>
              <DateTime value={auction.startsAt} timeZone={auction.timeZone} />
            </>
          )}
        </div>
      )}
      {detail && <div className={styles.description}>{detail.description}</div>}
      {!isCancelled && rules && (
        <details className={styles.rules}>
          <summary>Как проходят торги</summary>
          Лоты открываются по очереди. На каждый лот отведено{' '}
          {rules.initialDurationSeconds} сек. Если ставку примут в последние{' '}
          {rules.extensionWindowSeconds} сек., таймер снова покажет{' '}
          {rules.extensionWindowSeconds} сек., если позволяет общий лимит в{' '}
          {rules.maximumDurationSeconds} сек. с открытия лота.
        </details>
      )}
    </Panel>
  )
}

function ResumeTime({ auction }: { auction: Auction | null }) {
  if (!auction) {
    return <>Расписание в карточке аукциона</>
  }

  if (!auction.resumeAt) {
    return <>Время продолжения пока неизвестно</>
  }

  return (
    <>
      Продолжение не раньше{' '}
      <DateTime value={auction.resumeAt} timeZone={auction.timeZone} />
    </>
  )
}
