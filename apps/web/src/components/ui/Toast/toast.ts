'use client'

import { toast as sonner, type ToastT } from 'sonner'
import { toastDurationMs } from '../../../constants/timing'

type ToastOptions = {
  id?: string
  duration?: number
}

// После закрытия тот же сигнал может прийти ещё до конца анимации.
// Повторно используем ID Sonner только для открытого сообщения.
const visibleIds = new Map<string, ToastT['id']>()

function show(type: 'info' | 'success' | 'warning' | 'error') {
  return (message: string, options: ToastOptions = {}) => {
    const { id = crypto.randomUUID(), duration = toastDurationMs } = options

    function forget(entry: ToastT) {
      if (visibleIds.get(id) === entry.id) {
        visibleIds.delete(id)
      }
    }

    const visibleId = sonner[type](message, {
      id: visibleIds.get(id),
      duration,
      dismissible: duration !== Infinity,
      onDismiss: forget,
      onAutoClose: forget,
    })

    visibleIds.set(id, visibleId)

    return id
  }
}

export const toast = {
  info: show('info'),
  success: show('success'),
  warning: show('warning'),
  error: show('error'),
  dismiss(id?: string) {
    if (id === undefined) {
      visibleIds.clear()
      sonner.dismiss()

      return
    }

    const visibleId = visibleIds.get(id)

    if (visibleId !== undefined) {
      visibleIds.delete(id)
      sonner.dismiss(visibleId)
    }
  },
}
