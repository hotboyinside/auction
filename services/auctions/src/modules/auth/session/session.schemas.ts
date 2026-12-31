import { emailCodeField } from '@auction/api-client/validation'
import { actorRoles } from '@auction/http'

export const challengeParams = {
  type: 'object',
  properties: { challengeId: { type: 'string', format: 'uuid' } },
  required: ['challengeId'],
} as const

export const confirmationBody = {
  type: 'object',
  properties: { code: emailCodeField },
  required: ['code'],
  additionalProperties: false,
} as const

export const sessionResponse = {
  type: 'object',
  properties: {
    userId: { type: 'string', format: 'uuid' },
    roles: {
      type: 'array',
      items: { type: 'string', enum: actorRoles },
    },
    csrfToken: { type: 'string', minLength: 1, maxLength: 300 },
    returnTo: {
      anyOf: [{ type: 'string', format: 'uri-reference' }, { type: 'null' }],
    },
  },
  required: ['userId', 'roles', 'csrfToken', 'returnTo'],
} as const

export const logoutHeaders = {
  type: 'object',
  properties: {
    'x-csrf-token': { type: 'string', minLength: 1, maxLength: 300 },
  },
} as const
