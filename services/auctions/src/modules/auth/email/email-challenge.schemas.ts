export const challengeHeaders = {
  type: 'object',
  properties: { 'idempotency-key': { type: 'string', format: 'uuid' } },
  required: ['idempotency-key'],
} as const

export const challengeBody = {
  type: 'object',
  properties: {
    email: { type: 'string', format: 'email', maxLength: 254 },
    returnTo: {
      type: 'string',
      pattern: '^/(?:[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*/?)?$',
      maxLength: 400,
    },
  },
  required: ['email'],
  additionalProperties: false,
} as const

export const challengeResponse = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    expiresAt: { type: 'string', format: 'date-time' },
    resendAfter: { type: 'string', format: 'date-time' },
  },
  required: ['id', 'expiresAt', 'resendAfter'],
} as const
