import { Badge } from '../../ui/Badge'
import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import { clockTime, rejectionReasons } from '../utils/presentation'
import type { BidDecision } from '../utils/types'
import styles from './BidHistory.module.scss'

export type BidHistoryProps = {
  decisions: readonly BidDecision[]
  timeZone: string
}

export function BidHistory({ decisions, timeZone }: BidHistoryProps) {
  return (
    <Panel className={styles.history}>
      <h2>Мои ставки за этот сеанс</h2>
      {decisions.length === 0 ? (
        <p>Здесь появятся принятые и отклонённые ставки за этот лот</p>
      ) : (
        <ol>
          {decisions.map((decision) => (
            <li key={decision.id}>
              <time dateTime={decision.decidedAt}>
                {clockTime(decision.decidedAt, timeZone)}
              </time>
              <Money amountMinor={decision.amountMinor} />
              {decision.outcome === 'accepted' ? (
                <Badge tone="success">Принята</Badge>
              ) : (
                <>
                  <Badge tone="danger">Отклонена</Badge>
                  <p>{rejectionReasons[decision.reason]}</p>
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}
