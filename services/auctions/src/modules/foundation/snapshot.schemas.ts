import { requestLimits } from '@auction/api-client/limits'
import { publicAuctionStatuses } from '@auction/api-client/auction-statuses'
import {
  id,
  version,
  dateTime,
  nullableText,
  publicReasonCode,
  lotState,
} from '../../utils/auction-schemas.js'

export const snapshotParams = {
  type: 'object',
  properties: { auctionId: id },
  required: ['auctionId'],
  additionalProperties: false,
} as const

export const streamHeaders = {
  type: 'object',
  properties: {
    'last-event-id': {
      type: 'string',
      minLength: 1,
      maxLength: requestLimits.maxLastEventIdLength,
    },
  },
} as const

const nullableLot = { anyOf: [lotState, { type: 'null' }] } as const

export const snapshotResponse = {
  type: 'object',
  properties: {
    auctionId: id,
    auctionVersion: version,
    status: {
      type: 'string',
      enum: publicAuctionStatuses,
    },
    serverNow: dateTime,
    activeLot: nullableLot,
    lastSettledLot: nullableLot,
    publicReasonCode,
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
