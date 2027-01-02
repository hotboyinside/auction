import { listingPhotoLimits } from '@auction/api-client/limits'

export const uploadTempDirectoryPrefix = 'auction-upload-'

export const uploadLimits = {
  fileBytes: listingPhotoLimits.maxFileBytes,
  pixels: listingPhotoLimits.maxPixels,
  fieldBytes: 32,
  files: 1,
  fields: 1,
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
