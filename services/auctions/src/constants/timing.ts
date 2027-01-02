const secondsPerMinute = 60
const secondsPerHour = 3_600
const hoursPerDay = 24

export const millisecondsPerSecond = 1_000

const millisecondsPerMinute = secondsPerMinute * millisecondsPerSecond

export const deliveryQuoteLifetimeMs = 15 * millisecondsPerMinute

export const orderLookupTimeoutMs = 1_500

export const emailChallengeTiming = {
  guestLifetimeSeconds: hoursPerDay * secondsPerHour,
  challengeLifetimeMs: 10 * millisecondsPerMinute,
  resendIntervalMs: millisecondsPerMinute,
  rateWindowMs: 15 * millisecondsPerMinute,
} as const

export const otpDeliveryTiming = {
  leaseMs: millisecondsPerMinute,
  retryDelayMs: 2 * millisecondsPerSecond,
} as const

export const outboxRelayTiming = {
  idlePollMs: 250,
} as const

export const settlementTiming = {
  idlePollMs: 250,
  retryDelayMs: 2 * millisecondsPerSecond,
} as const

export const sessionTiming = {
  accessLifetimeMs: 15 * millisecondsPerMinute,
  refreshGraceMs: 30 * millisecondsPerSecond,
  lifetimeMs: 7 * hoursPerDay * secondsPerHour * millisecondsPerSecond,
} as const

export const localIdentityTiming = {
  assertionLifetimeMs: millisecondsPerMinute,
} as const

export const postgresTimeouts = {
  connectionMs: 2_500,
  queryMs: 2_500,
} as const

export const snapshotTiming = {
  refreshIntervalMs: 10_000,
  listenerInitialRetryMs: 1_000,
  listenerMaxRetryMs: 10_000,
  listenerRetryBackoffMultiplier: 2,
} as const
