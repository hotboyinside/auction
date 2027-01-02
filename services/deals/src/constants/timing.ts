export const postgresTimeouts = {
  connectionMs: 2_500,
  queryMs: 2_500,
} as const

export const authTiming = {
  introspectionTimeoutMs: 2_500,
} as const

export const orderRetryPollMs = 1_000

export const fakeCheckoutLifetimeMs = 10 * 60 * 1_000
