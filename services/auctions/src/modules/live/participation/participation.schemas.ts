import type { components } from '@auction/api-client'
import { dateTime, id, lotState } from '../../../utils/auction-schemas.js'
import { nullableId } from '../../../utils/resource-schemas.js'
import { deliveryQuote } from '../../delivery/delivery.schemas.js'

export type Participation = components['schemas']['Participation']

export const participationResponse = {
  type: 'object',
  required: [
    'lotId',
    'live',
    'serverNow',
    'myStatus',
    'latestBidRequestId',
    'lockedDelivery',
    'orderAvailability',
    'orderId',
    'payBy',
    'actions',
  ],
  properties: {
    lotId: id,
    live: lotState,
    serverNow: dateTime,
    myStatus: {
      type: 'string',
      enum: [
        'not_participating',
        'leading',
        'outbid',
        'won',
        'lost',
        'unsold',
        'cancelled',
      ],
    },
    latestBidRequestId: nullableId,
    lockedDelivery: { anyOf: [deliveryQuote, { type: 'null' }] },
    orderAvailability: {
      type: 'string',
      enum: ['none', 'preparing', 'available', 'temporarily_unavailable'],
    },
    orderId: nullableId,
    payBy: { anyOf: [dateTime, { type: 'null' }] },
    actions: {
      type: 'array',
      items: {
        type: 'string',
        enum: ['choose_delivery', 'bid', 'open_order', 'contact_support'],
      },
    },
  },
} as const
