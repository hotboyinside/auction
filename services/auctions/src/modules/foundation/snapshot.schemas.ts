const id = {
  type: 'string',
  format: 'uuid',
  minLength: 36,
  maxLength: 36,
} as const

const dateTime = { type: 'string', format: 'date-time' } as const
const version = {
  type: 'integer',
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
} as const

const nullableText = {
  type: ['string', 'null'],
  minLength: 1,
  maxLength: 600,
} as const

const amount = {
  type: ['integer', 'null'],
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER,
} as const

const nullableDateTime = { anyOf: [dateTime, { type: 'null' }] } as const

export const snapshotParams = {
  type: 'object',
  properties: { auctionId: id },
  required: ['auctionId'],
  additionalProperties: false,
} as const

export const streamHeaders = {
  type: 'object',
  properties: {
    'last-event-id': { type: 'string', minLength: 1, maxLength: 100 },
  },
} as const

const publicOutcome = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['sold', 'unsold', 'cancelled'] },
    finalizedAt: dateTime,
    finalPriceMinor: amount,
    publicReason: nullableText,
  },
  required: ['status', 'finalizedAt', 'finalPriceMinor', 'publicReason'],
} as const

const lotState = {
  type: 'object',
  properties: {
    lotId: id,
    lotVersion: version,
    status: {
      type: 'string',
      enum: ['scheduled', 'open', 'suspended', 'sold', 'unsold', 'cancelled'],
    },
    currentPriceMinor: amount,
    nextBidMinor: amount,
    endsAt: nullableDateTime,
    hardEndsAt: nullableDateTime,
    outcome: { anyOf: [publicOutcome, { type: 'null' }] },
  },
  required: [
    'lotId',
    'lotVersion',
    'status',
    'currentPriceMinor',
    'nextBidMinor',
    'endsAt',
    'hardEndsAt',
    'outcome',
  ],
} as const

const nullableLot = { anyOf: [lotState, { type: 'null' }] } as const

export const snapshotResponse = {
  type: 'object',
  properties: {
    auctionId: id,
    auctionVersion: version,
    status: {
      type: 'string',
      enum: ['scheduled', 'live', 'paused', 'completed', 'cancelled'],
    },
    serverNow: dateTime,
    activeLot: nullableLot,
    lastSettledLot: nullableLot,
    publicReason: nullableText,
  },
  required: [
    'auctionId',
    'auctionVersion',
    'status',
    'serverNow',
    'activeLot',
    'lastSettledLot',
    'publicReason',
  ],
} as const
