export const uuid = { type: 'string', format: 'uuid' } as const
export const timestamp = { type: 'string', format: 'date-time' } as const
export const nullableId = { anyOf: [uuid, { type: 'null' }] } as const

export const commandHeaders = {
  type: 'object',
  required: ['idempotency-key'],
  properties: {
    'idempotency-key': uuid,
    'if-match': { type: 'string', minLength: 1, maxLength: 128 },
  },
} as const

export const pageQuery = {
  type: 'object',
  additionalProperties: false,
  properties: {
    cursor: { type: 'string', minLength: 1, maxLength: 512 },
    limit: { type: 'string', pattern: '^(?:[1-9]|[1-9][0-9]|100)$' },
  },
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
