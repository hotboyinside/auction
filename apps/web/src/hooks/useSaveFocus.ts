'use client'

import { useLayoutEffect, useRef } from 'react'

type VersionedResource = { id: string; version: number }

export function useSaveFocus<T extends HTMLElement>(
  resource: VersionedResource | null,
  isPending: boolean,
  hasError: boolean,
) {
  const target = useRef<T>(null)
  const requested = useRef<VersionedResource | null | undefined>(undefined)

  function requestFocus() {
    requested.current = resource && {
      id: resource.id,
      version: resource.version,
    }
  }

  useLayoutEffect(() => {
    const before = requested.current

    if (before === undefined || isPending) {
      return
    }

    if (hasError || !resource || (before && before.id !== resource.id)) {
      requested.current = undefined

      return
    }

    if (before && resource.version <= before.version) {
      return
    }

    // После замены формы фокус уходит на body. Не прерываем навигацию пользователя.
    requested.current = undefined

    if (document.activeElement === document.body) {
      target.current?.focus()
    }
  }, [resource, isPending, hasError])

  return { target, requestFocus }
}
