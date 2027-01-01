import type { components } from '@auction/api-client'

type Schemas = components['schemas']

export type BuyerOrder = Schemas['BuyerOrder']
export type FulfillmentContact = Schemas['FulfillmentContact']
export type PaymentAttempt = Schemas['PaymentAttempt']
export type Claim = Schemas['Claim']
export type ClaimInput = Schemas['ClaimInput']
export type ClaimEvidenceInput = Schemas['ClaimEvidenceInput']
export type Cancellation = Schemas['Cancellation']
export type CancellationInput = Schemas['CancellationInput']
export type SupportInput = Schemas['SupportInput']
export type SupportTicket = Schemas['SupportTicket']
export type UploadStatus = Schemas['UploadStatus']
