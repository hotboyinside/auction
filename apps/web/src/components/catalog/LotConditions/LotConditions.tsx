import type { ReactNode } from 'react'
import { Panel } from '../../ui/Panel'
import type { Lot } from '../utils/types'
import styles from './LotConditions.module.scss'

export type LotConditionsProps = {
  lot: Pick<
    Lot,
    'description' | 'condition' | 'contents' | 'provenance' | 'seller'
  >
  delivery?: ReactNode
}

export function LotConditions({ lot, delivery }: LotConditionsProps) {
  return (
    <Panel>
      <h2 className={styles.title}>О лоте</h2>
      <div className={styles.description}>{lot.description}</div>
      <dl className={styles.details}>
        <div>
          <dt>Состояние и дефекты</dt>
          <dd>{lot.condition}</dd>
        </div>
        <div>
          <dt>В комплекте</dt>
          <dd>{lot.contents}</dd>
        </div>
        <div>
          <dt>Происхождение</dt>
          <dd>{lot.provenance}</dd>
        </div>
        <div>
          <dt>Продавец</dt>
          <dd>{lot.seller.displayName}</dd>
        </div>
        <div>
          <dt>Доставка</dt>
          <dd>
            {delivery ??
              'Выберите город и пункт выдачи, чтобы узнать стоимость и срок доставки.'}
          </dd>
        </div>
      </dl>
    </Panel>
  )
}
