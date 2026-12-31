'use client'

import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import styles from './Dialog.module.scss'

type DialogProps = {
  title: string
  children: ReactNode
  isOpen: boolean
  onClose: () => void
}

export function Dialog({ isOpen, title, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  // Закрываем до удаления из DOM, чтобы браузер вернул фокус инициатору.
  useLayoutEffect(() => {
    const dialog = ref.current

    if (!isOpen || !dialog) {
      return
    }

    dialog.showModal()

    return () => dialog.close()
  }, [isOpen])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={styles.dialog}
      onClose={(event) => {
        if (isOpen && !event.currentTarget.open) {
          onClose()
        }
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  )
}
