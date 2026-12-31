import { millisecondsPerSecond } from '../../../constants/timing'

export function secondsUntil(nowMs: number, deadlineMs: number) {
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / millisecondsPerSecond))
}
