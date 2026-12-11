const uuid = {
  type: 'string',
  format: 'uuid',
  minLength: 36,
  maxLength: 36,
} as const

export const uploadParams = {
  type: 'object',
  properties: { uploadId: uuid },
  required: ['uploadId'],
} as const

export const uploadHeaders = {
  type: 'object',
  properties: { 'idempotency-key': uuid },
  required: ['idempotency-key'],
} as const

const resultFields = {
  id: uuid,
  expiresAt: { type: 'string', format: 'date-time' },
} as const

const required = ['id', 'status', 'expiresAt'] as const
const uploadStates = ['ready', 'processing'] as const

export const uploadResult = {
  type: 'object',
  properties: {
    ...resultFields,
    status: { type: 'string', enum: uploadStates },
  },
  required,
} as const

export const uploadStatus = {
  type: 'object',
  properties: {
    ...resultFields,
    status: { type: 'string', enum: [...uploadStates, 'rejected'] },
  },
  required,
} as const
