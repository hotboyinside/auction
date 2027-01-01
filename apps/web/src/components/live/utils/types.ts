import type { components } from '@auction/api-client'

type Schemas = components['schemas']

export type BidDecision = Schemas['BidDecision']
export type BidIntent = Schemas['BidIntent']
export type Participation = Schemas['Participation']
export type PublicOutcome = Schemas['PublicOutcome']
export type Pause = Pick<
  Schemas['AuctionSnapshot'],
  'publicReasonCode' | 'publicReason' | 'resumeAt'
>

export type BidRequest = {
  lotId: string
  bidRequestId: string
  intent: BidIntent
}

export type BidState =
  | { status: 'ready' }
  | { status: 'sent' | 'checking' | 'unknown'; request: BidRequest }
  | { status: 'decided'; decision: BidDecision; deliveryQuoteId: string }
