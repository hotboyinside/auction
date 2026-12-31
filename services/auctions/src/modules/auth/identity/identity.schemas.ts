import { emailField } from '@auction/api-client/validation'
import { actorRoles } from '@auction/http'

export const introspectionBody = {
  type: 'object',
  properties: { intent: { type: 'string', enum: ['read', 'write'] } },
  required: ['intent'],
  additionalProperties: false,
} as const

export const introspectionResponse = {
  type: 'object',
  properties: {
    userId: { type: 'string', format: 'uuid' },
    roles: {
      type: 'array',
      items: { type: 'string', enum: actorRoles },
    },
    hasEditorMfa: { type: 'boolean' },
  },
  required: ['userId', 'roles', 'hasEditorMfa'],
} as const

export const editorAssertionBody = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    email: emailField,
    hasMfa: { type: 'boolean' },
    expiresAtMs: {
      type: 'integer',
      minimum: 0,
      maximum: Number.MAX_SAFE_INTEGER,
    },
  },
  required: ['id', 'email', 'hasMfa', 'expiresAtMs'],
  additionalProperties: false,
} as const
