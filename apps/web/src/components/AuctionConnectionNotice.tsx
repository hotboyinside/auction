'use client'

import { useEffect, useRef } from 'react'
import { Alert } from './ui/Alert'
import { toast } from './ui/Toast'

type Props = { auctionId: string; isStale: boolean }

export function AuctionConnectionNotice({ auctionId, isStale }: Props) {
  const noticeId = 'auction-connection:' + auctionId
  const disconnectedId = useRef<string | null>(null)

  useEffect(() => () => toast.dismiss(noticeId), [noticeId])

  useEffect(() => {
    if (isStale) {
      disconnectedId.current = noticeId
      toast.dismiss(noticeId)
    } else if (disconnectedId.current === noticeId) {
      disconnectedId.current = null
      toast.success('Связь восстановлена', { id: noticeId })
    }
  }, [noticeId, isStale])

  if (!isStale) {
    return null
  }

  return (
    <Alert tone="warning">
      Связь с аукционом прервалась. Цена и таймер могут быть неактуальны.
    </Alert>
  )
}
