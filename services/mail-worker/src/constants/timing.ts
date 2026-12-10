export const mailDeliveryTiming = {
  ownerTimeoutMs: 5_000,
  maxDeferredDelayMs: 60_000,
} as const

export const smtpTimeouts = {
  connectionMs: 5_000,
  greetingMs: 5_000,
  socketMs: 10_000,
} as const
