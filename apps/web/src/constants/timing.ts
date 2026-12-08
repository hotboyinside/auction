export const httpTimeouts = {
  requestMs: 2_500,
  guestBootstrapMs: 1_000,
} as const

export const auctionStreamTiming = {
  freshnessTimeoutMs: 25_000,
  recoveryNoticeMs: 4_000,
  initialRetryDelayMs: 2_000,
  maxRetryDelayMs: 30_000,
  retryBackoffMultiplier: 2,
} as const
