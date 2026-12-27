import { EmptyState } from '../../ui/EmptyState'
import { LotCard } from '../LotCard'
import type { LotSummary, LotLiveState } from '../utils/types'
import styles from './LotQueue.module.scss'

export type LotQueueProps = {
  lots: LotSummary[]
  states?: Record<string, LotLiveState>
}

export function LotQueue({ lots, states }: LotQueueProps) {
  if (!lots.length) {
    return (
      <EmptyState title="Очередь пуста">
        Здесь появятся лоты в порядке торгов.
      </EmptyState>
    )
  }

  return (
    <ol className={styles.queue} aria-label="Очередь лотов">
      {lots.map((lot) => (
        <li key={lot.id} value={lot.position}>
          <LotCard lot={lot} live={states?.[lot.id]} layout="row" />
        </li>
      ))}
    </ol>
  )
}
