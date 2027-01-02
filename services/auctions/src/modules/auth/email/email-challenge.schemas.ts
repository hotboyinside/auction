import { requestLimits } from '@auction/api-client/limits'
import { emailField } from '@auction/api-client/validation'

export const challengeHeaders = {
  type: 'object',
  properties: { 'idempotency-key': { type: 'string', format: 'uuid' } },
  required: ['idempotency-key'],
} as const

export const challengeBody = {
  type: 'object',
  properties: {
    email: emailField,
    returnTo: {
      type: 'string',
      pattern: '^/(?:[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*/?)?$',
      maxLength: requestLimits.maxReturnToLength,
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
