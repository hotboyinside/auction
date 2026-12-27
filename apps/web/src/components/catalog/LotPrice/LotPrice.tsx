import { Money } from '../../ui/Money'
import { Panel } from '../../ui/Panel'
import { Badge } from '../../ui/Badge'
import type { Lot } from '../utils/types'
import { lotStatus, observedPrice, PublicReason } from '../utils/presentation'
import styles from './LotPrice.module.scss'

export type LotPriceProps = Pick<
  Lot,
  'live' | 'startPriceMinor' | 'bidStepMinor'
>

export function LotPrice({
  live,
  startPriceMinor,
  bidStepMinor,
}: LotPriceProps) {
  const status = lotStatus(live)
  const price = observedPrice(live)
  const reason = live.status === 'cancelled' && live.outcome

  return (
    <Panel>
      <div className={styles.state}>
        <Badge tone={status.tone}>{status.label}</Badge>
        {reason && <PublicReason {...reason} />}
        {live.status === 'unsold' && <span>Ставок не было.</span>}
      </div>
      <dl className={styles.prices}>
        {price && (
          <div className={styles.observed}>
            <dt>{price.label}</dt>
            <dd>
              <Money amountMinor={price.amountMinor} />
            </dd>
          </div>
        )}
        <div>
          <dt>Стартовая цена</dt>
          <dd>
            <Money amountMinor={startPriceMinor} />
          </dd>
        </div>
        <div>
          <dt>Шаг ставки</dt>
          <dd>
            <Money amountMinor={bidStepMinor} />
          </dd>
        </div>
      </dl>
    </Panel>
  )
}
