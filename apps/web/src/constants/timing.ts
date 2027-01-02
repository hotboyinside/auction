export const millisecondsPerSecond = 1_000
export const maxRetryAfterSeconds = 3_600

export const httpTimeouts = {
  requestMs: 2_500,
  guestBootstrapMs: 1_000,
} as const

export const toastDurationMs = 4_000

export const auctionStreamTiming = {
  freshnessTimeoutMs: 25_000,
  initialRetryDelayMs: 2_000,
  maxRetryDelayMs: 30_000,
  retryBackoffMultiplier: 2,
} as const

// Максимальная задержка таймера браузера в миллисекундах.
export const maxTimerDelayMs = 2_147_483_647
