export const uploadTempDirectoryPrefix = 'auction-upload-'

export const uploadLimits = {
  fileBytes: 5 * 1024 * 1024,
  pixels: 16_000_000,
  fieldBytes: 32,
  concurrentPerSeller: 2,
  concurrentPerReplica: 4,
} as const

export const uploadTiming = {
  storageTimeoutMs: 8_000,
  receiveTimeoutMs: 30_000,
  retryAfterSeconds: 2,
} as const

export const photoPublicationTiming = {
  idlePollMs: 1_000,
  leaseMs: 60_000,
} as const
