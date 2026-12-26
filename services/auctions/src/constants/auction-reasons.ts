import type { components } from '@auction/api-client'

export type PublicReasonCode = components['schemas']['PublicReasonCode']

export const withdrawalReasonCodes = {
  lot: 'lot_withdrawn',
  auction: 'all_lots_withdrawn',
} as const satisfies Record<string, PublicReasonCode>

export const withdrawalReasons = {
  [withdrawalReasonCodes.lot]:
    'The editor withdrew this lot before bidding opened',
  [withdrawalReasonCodes.auction]:
    'The auction was cancelled before it started because all lots were withdrawn',
} as const satisfies Record<PublicReasonCode, string>
