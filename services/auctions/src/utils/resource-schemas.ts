import { ifMatchField, paginationFields } from '@auction/api-client/validation'

export const uuid = { type: 'string', format: 'uuid' } as const
export const timestamp = { type: 'string', format: 'date-time' } as const
export const nullableId = { anyOf: [uuid, { type: 'null' }] } as const

export const commandHeaders = {
  type: 'object',
  required: ['idempotency-key'],
  properties: {
    'idempotency-key': uuid,
    'if-match': ifMatchField,
  },
} as const

export const pageQuery = {
  type: 'object',
  additionalProperties: false,
  properties: paginationFields,
} as const

export function page<T>(items: T) {
  return {
    type: 'object',
    required: ['data', 'pagination'],
    properties: {
      data: { type: 'array', items },
      pagination: {
        type: 'object',
        required: ['nextCursor'],
        properties: { nextCursor: { type: ['string', 'null'] } },
      },
    },
  } as const
}
