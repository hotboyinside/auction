import { useId, type ReactNode } from 'react'
import styles from './ActionList.module.scss'

type ActionListProps = {
  title: string
  isCompact?: boolean
  items: readonly {
    id: string
    title: string
    details?: ReactNode
    action: ReactNode
  }[]
}

export function ActionList({
  title,
  items,
  isCompact = false,
}: ActionListProps) {
  const id = useId()

  return (
    <section
      className={styles.list}
      data-compact={isCompact}
      aria-labelledby={id}
    >
      <h2 id={id}>{title}</h2>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <div>
              <h3>{item.title}</h3>
              {item.details}
            </div>
            {item.action}
          </li>
        ))}
      </ul>
    </section>
  )
}
