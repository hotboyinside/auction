export const apiErrorCodes = {
  challengeExpired: 'CHALLENGE_EXPIRED',
  deliverySelectionLocked: 'DELIVERY_SELECTION_LOCKED',
  forbidden: 'FORBIDDEN',
  guestContextRefreshRequired: 'GUEST_CONTEXT_REFRESH_REQUIRED',
  idempotencyKeyReused: 'IDEMPOTENCY_KEY_REUSED',
  internalError: 'INTERNAL_ERROR',
  invalidRequest: 'INVALID_REQUEST',
  notFound: 'NOT_FOUND',
  preconditionRequired: 'PRECONDITION_REQUIRED',
  rateLimited: 'RATE_LIMITED',
  resourceVersionConflict: 'RESOURCE_VERSION_CONFLICT',
  serviceUnavailable: 'SERVICE_UNAVAILABLE',
  sessionRequired: 'SESSION_REQUIRED',
  stateConflict: 'STATE_CONFLICT',
  uploadInvalidImage: 'UPLOAD_INVALID_IMAGE',
  uploadTimeout: 'UPLOAD_TIMEOUT',
  uploadTooLarge: 'UPLOAD_TOO_LARGE',
  uploadUnsupportedType: 'UPLOAD_UNSUPPORTED_TYPE',
  validationFailed: 'VALIDATION_FAILED',
} as const

export type ApiErrorCode = (typeof apiErrorCodes)[keyof typeof apiErrorCodes]
