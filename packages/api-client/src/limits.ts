const maxFileMiB = 5
const maxMegapixels = 16

export const listingPhotoLimits = {
  maxFileMiB,
  maxMegapixels,
  maxFileBytes: maxFileMiB * 1024 * 1024,
  maxPixels: maxMegapixels * 1_000_000,
} as const

export const listingLimits = {
  maxTitleLength: 140,
  maxDescriptionLength: 4000,
  maxConditionLength: 1500,
  maxProvenanceLength: 1000,
  maxContentsLength: 1500,
  maxReviewReasonLength: 1000,
  minPhotos: 1,
  maxPhotos: 12,
  minRoutes: 1,
  maxRoutes: 100,
  minEstimatedDays: 1,
  maxEstimatedDays: 120,
} as const

export const sellerLimits = {
  maxDisplayNameLength: 100,
  maxPhoneLength: 40,
  maxReviewReasonLength: 1000,
} as const

export const deliveryLimits = {
  maxCityQueryLength: 80,
  maxCityNameLength: 100,
  maxAddressLength: 300,
  maxTrackingNumberLength: 100,
} as const

export const orderLimits = {
  maxAttachments: 8,
  maxCancellationReasonLength: 1500,
  maxMessageLength: 3000,
} as const

export const editorLimits = {
  maxReasonLength: 1000,
} as const

export const auctionLimits = {
  maxTitleLength: 140,
  maxDescriptionLength: 2000,
  maxTimeZoneLength: 80,
  maxDurationSeconds: 3600,
  maxListings: 100,
  maxWithdrawalReasonLength: 1000,
  maxPublicReasonLength: 600,
} as const

export const requestLimits = {
  maxIfMatchLength: 128,
  maxCursorLength: 512,
  maxReturnToLength: 400,
  maxCsrfTokenLength: 300,
  maxLastEventIdLength: 100,
} as const
