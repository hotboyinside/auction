import { Link } from '../Link'
import styles from './Navigation.module.scss'

type NavigationProps = {
  label: string
  items: readonly { href: string; label: string }[]
  currentHref: string
}

export function Navigation({ label, items, currentHref }: NavigationProps) {
  return (
    <nav aria-label={label} className={styles.navigation}>
      {items.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === currentHref ? 'page' : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
