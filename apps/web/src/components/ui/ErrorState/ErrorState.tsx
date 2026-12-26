import { AlertCircleIcon } from '../../icons/AlertCircleIcon'
import { RefreshIcon } from '../../icons/RefreshIcon'
import { Button } from '../Button'
import { Panel } from '../Panel'
import styles from './ErrorState.module.scss'

type ErrorStateProps = {
  title: string
  message: string
  onRetry: () => void
  isRetrying?: boolean
}

export function ErrorState({
  title,
  message,
  onRetry,
  isRetrying,
}: ErrorStateProps) {
  return (
    <Panel className={styles.panel}>
      <div className={styles.description} role="alert">
        <AlertCircleIcon size={32} className={styles.icon} />
        <h2 className={styles.heading}>{title}</h2>
        <p className={styles.message}>{message}</p>
      </div>
      <Button
        variant="secondary"
        isLoading={isRetrying}
        loadingLabel="Загружаем"
        onClick={() => onRetry()}
      >
        <span className={styles.retry}>
          <RefreshIcon size={16} />
          Повторить
        </span>
      </Button>
    </Panel>
  )
}
