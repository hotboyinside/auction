import type { components } from '@auction/api-client'

type CheckoutAction = components['schemas']['CheckoutAction']
type PaymentFailure = components['schemas']['PaymentFailure']

export type PaymentInput = {
  operationId: string
  orderId: string
  amountMinor: number
  currency: 'RUB'
}

export type RefundInput = PaymentInput & { providerPaymentId: string }
export type PayoutInput = RefundInput & { payeeId: string }

export type ProviderCommand =
  | (PaymentInput & { kind: 'payment' })
  | (RefundInput & { kind: 'refund' })
  | (PayoutInput & { kind: 'payout' })

// Сумма и идентификаторы из ответа поставщика сверяются с сохранённой командой.
export type ProviderOperation = PaymentInput & {
  providerOperationId: string
  kind: ProviderCommand['kind']
  updatedAt: string
} & (
    | { kind: 'payment'; status: 'requires_action'; action: CheckoutAction }
    | { status: 'processing' | 'succeeded' }
    | { status: 'failed' | 'expired' | 'cancelled'; failure: PaymentFailure }
  )

export type ProviderResult =
  | ProviderOperation
  | {
      operationId: string
      status: 'unknown'
      reason: 'timeout' | 'unavailable'
    }

export type ProviderWebhook = {
  headers: Readonly<Record<string, string | string[] | undefined>>
  rawBody: Buffer
}

export type ProviderEvent = {
  eventId: string
  operation: ProviderOperation
}

export interface PaymentProvider {
  readonly capabilities: {
    readonly canReplayByOperationId: boolean
    readonly canPayOutToIndividuals: boolean
    readonly canRefundInFull: boolean
    readonly canHoldUntilPayout: boolean
  }
  create(input: PaymentInput): Promise<ProviderResult>
  lookup(operationId: string): Promise<ProviderResult | { status: 'not_found' }>
  verifyWebhook(webhook: ProviderWebhook): Promise<ProviderEvent | null>
  payout(input: PayoutInput): Promise<ProviderResult>
  refund(input: RefundInput): Promise<ProviderResult>
}
