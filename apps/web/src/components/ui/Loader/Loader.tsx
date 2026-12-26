import styles from './Loader.module.scss'

export function LoaderIcon() {
  return <span aria-hidden="true" className={styles.icon} />
}

export function Loader({ label = 'Загружаем…' }: { label?: string }) {
  return (
    <span className={styles.loader} role="status">
      <LoaderIcon />
      {label}
    </span>
  )
}
