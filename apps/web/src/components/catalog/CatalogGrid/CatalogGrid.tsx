import { Children, type ReactNode } from 'react'
import { EmptyState } from '../../ui/EmptyState'
import { ErrorState } from '../../ui/ErrorState'
import { Loader } from '../../ui/Loader'
import styles from './CatalogGrid.module.scss'

export type CatalogGridProps = {
  children?: ReactNode
  empty?: ReactNode
} & (
  | { status?: 'ready' | 'loading' }
  | { status: 'error'; onRetry: () => void; isRetrying?: boolean }
)

export function CatalogGrid(props: CatalogGridProps) {
  if (props.status === 'loading') {
    return <Loader label="Загружаем подборку…" />
  }

  if (props.status === 'error') {
    return (
      <ErrorState
        title="Не удалось загрузить подборку"
        message="Проверьте подключение к интернету и попробуйте ещё раз."
        onRetry={props.onRetry}
        isRetrying={props.isRetrying}
      />
    )
  }

  if (!Children.toArray(props.children).length) {
    return (
      props.empty ?? (
        <EmptyState title="В подборке пока нет лотов">
          Здесь появятся вещи, когда редактор опубликует подборку.
        </EmptyState>
      )
    )
  }

  return <div className={styles.grid}>{props.children}</div>
}
