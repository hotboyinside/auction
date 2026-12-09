export type MessagingSchema = 'auctions' | 'deals'

export const deliverySettings = {
  confirmTimeoutMs: 5_000,
  leaseMs: 30_000,
  maxAttempts: 6,
  firstRetryMs: 1_000,
  maxRetryMs: 30_000,
} as const

export function retryDelayMs(attempt: number) {
  return Math.min(
    deliverySettings.maxRetryMs,
    deliverySettings.firstRetryMs * 2 ** (attempt - 1),
  )
}
