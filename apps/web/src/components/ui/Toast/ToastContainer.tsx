'use client'

import { Toaster } from 'sonner'
import { AlertCircleIcon } from '../../icons/AlertCircleIcon'
import { AlertTriangleIcon } from '../../icons/AlertTriangleIcon'
import { CheckCircleIcon } from '../../icons/CheckCircleIcon'
import { InfoIcon } from '../../icons/InfoIcon'
import styles from './ToastContainer.module.scss'

export function ToastContainer() {
  return (
    <Toaster
      icons={{
        info: <InfoIcon size={16} />,
        success: <CheckCircleIcon size={16} />,
        warning: <AlertTriangleIcon size={16} />,
        error: <AlertCircleIcon size={16} />,
      }}
      position="bottom-center"
      containerAriaLabel="Уведомления"
      offset="var(--space-4)"
      mobileOffset={{
        left: 'var(--space-4)',
        right: 'var(--space-4)',
        bottom: 'max(var(--space-4), env(safe-area-inset-bottom))',
      }}
      className={styles.toaster}
      toastOptions={{ className: styles.notice }}
    />
  )
}
