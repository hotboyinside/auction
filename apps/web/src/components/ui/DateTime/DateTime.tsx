import styles from './DateTime.module.scss'

type DateTimeProps = { value: string | null; timeZone: string }

export function DateTime({ value, timeZone }: DateTimeProps) {
  if (value === null) {
    return <span>Время не указано</span>
  }

  const date = new Date(value)
  const label = new Intl.DateTimeFormat('ru-RU', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'shortOffset',
    timeZone,
  }).format(date)

  return (
    <time className={styles.date} dateTime={value}>
      {label}
    </time>
  )
}
