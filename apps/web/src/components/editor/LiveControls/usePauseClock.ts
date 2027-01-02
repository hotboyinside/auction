import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { maxTimerDelayMs } from '../../../constants/timing'

// Измеряем прошедшее время от снимка, без зависимости от часов устройства.
export function usePauseClock(
  serverNow: string,
  proposed: string | null,
  announced?: string | null,
) {
  const serverMs = Date.parse(serverNow)
  const receivedAt = useRef(0)
  const [tick, setTick] = useState(serverMs)

  useLayoutEffect(() => {
    receivedAt.current = performance.now()
  }, [serverMs])

  const readNow = useCallback(
    () => serverMs + (performance.now() - receivedAt.current),
    [serverMs],
  )

  const now = Math.max(serverMs, tick)

  useEffect(() => {
    const deadlines = [proposed, announced]
      .map((value) => (value ? Date.parse(value) : NaN))
      .filter((time) => time > now)

    if (!deadlines.length) {
      return
    }

    const remaining = Math.min(...deadlines) - readNow()
    const timer = setTimeout(
      () => setTick(readNow()),
      Math.min(maxTimerDelayMs, Math.max(0, Math.ceil(remaining))),
    )

    return () => clearTimeout(timer)
  }, [now, readNow, proposed, announced])

  return { now, readNow }
}
