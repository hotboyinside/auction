import { isDeepStrictEqual } from 'node:util'
import { assertFakePaymentsAllowed } from '../../../config.js'
import { fakeCheckoutLifetimeMs } from '../../../constants/timing.js'
import type {
  PaymentProvider,
  ProviderCommand,
  ProviderOperation,
  ProviderResult,
} from '../port/payment-provider.js'
import { createFakeWebhooks } from './webhooks.js'

const failures = {
  declined: {
    status: 'failed',
    failure: { code: 'DECLINED', message: 'Payment declined' },
  },
  cancelled: {
    status: 'cancelled',
    failure: { code: 'CANCELLED', message: 'Payment cancelled' },
  },
  expired: {
    status: 'expired',
    failure: { code: 'EXPIRED', message: 'Payment expired' },
  },
} as const

type Outcome = 'succeeded' | 'amount_mismatch' | keyof typeof failures
type Scenario = Outcome | 'checkout' | 'processing' | 'lost_response'

type Options = {
  now?: () => number
  scenarioFor?: (command: Readonly<ProviderCommand>) => Scenario
}

type Entry = {
  command: ProviderCommand
  operation: ProviderOperation
}

function providerId(operationId: string) {
  return 'fake-' + operationId
}

function isPending(operation: ProviderOperation) {
  return (
    operation.status === 'requires_action' || operation.status === 'processing'
  )
}

function simulate(
  command: ProviderCommand,
  scenario: Scenario,
  now: number,
): ProviderOperation {
  const { kind, orderId, operationId, amountMinor, currency } = command
  const base = {
    orderId,
    operationId,
    providerOperationId: providerId(operationId),
    kind,
    amountMinor,
    currency,
    updatedAt: new Date(now).toISOString(),
  }

  switch (scenario) {
    case 'checkout':
      if (kind !== 'payment') {
        throw new Error('Only payments can have a checkout')
      }

      // Срок ссылки у поставщика независим от срока заказа в «Сделках».
      return {
        ...base,
        kind,
        status: 'requires_action',
        action: {
          kind: 'redirect',
          url:
            'https://checkout.example.test/pay/' +
            encodeURIComponent(operationId),
          expiresAt: new Date(now + fakeCheckoutLifetimeMs).toISOString(),
        },
      }
    case 'processing':
      return { ...base, status: 'processing' }
    case 'declined':
    case 'expired':
    case 'cancelled':
      return { ...base, ...failures[scenario] }
    case 'amount_mismatch':
      return {
        ...base,
        status: 'succeeded',
        amountMinor: amountMinor === 1 ? 2 : amountMinor - 1,
      }
    case 'lost_response':
    case 'succeeded':
      return { ...base, status: 'succeeded' }
  }
}

export function createFakePayments({
  now = Date.now,
  scenarioFor,
}: Options = {}) {
  assertFakePaymentsAllowed()
  const entries = new Map<string, Entry>()
  const webhooks = createFakeWebhooks()

  function checkTransfer(
    command: Exclude<ProviderCommand, { kind: 'payment' }>,
  ) {
    const payment = entries.get(command.providerPaymentId)

    if (
      payment?.command.kind !== 'payment' ||
      payment.command.orderId !== command.orderId ||
      payment.operation.status !== 'succeeded' ||
      payment.operation.amountMinor !== payment.command.amountMinor
    ) {
      throw new Error('A confirmed payment for this order is required')
    }

    if (
      command.kind === 'refund' &&
      command.amountMinor !== payment.command.amountMinor
    ) {
      throw new Error('Only a full refund is supported')
    }

    if (
      command.kind === 'payout' &&
      (!command.payeeId.trim() ||
        command.amountMinor > payment.command.amountMinor)
    ) {
      throw new Error('Invalid payout')
    }

    for (const entry of entries.values()) {
      if (
        entry.command.kind !== 'payment' &&
        entry.command.providerPaymentId === command.providerPaymentId &&
        (isPending(entry.operation) || entry.operation.status === 'succeeded')
      ) {
        throw new Error('A transfer already exists for this payment')
      }
    }
  }

  function execute(command: ProviderCommand): ProviderResult {
    const id = providerId(command.operationId)
    const previous = entries.get(id)

    if (previous) {
      if (!isDeepStrictEqual(previous.command, command)) {
        throw new Error('Operation ID reused with a different command')
      }

      return structuredClone(previous.operation)
    }

    if (
      !command.operationId.trim() ||
      !command.orderId.trim() ||
      !Number.isSafeInteger(command.amountMinor) ||
      command.amountMinor <= 0 ||
      command.currency !== 'RUB'
    ) {
      throw new Error('Invalid payment command')
    }

    if (command.kind !== 'payment') {
      checkTransfer(command)
    }

    const scenario =
      scenarioFor?.({ ...command }) ??
      (command.kind === 'payment' ? 'checkout' : 'succeeded')

    const operation = simulate(command, scenario, now())
    entries.set(id, { command, operation })

    if (scenario === 'lost_response') {
      return {
        operationId: command.operationId,
        status: 'unknown',
        reason: 'timeout',
      }
    }

    return structuredClone(operation)
  }

  const provider: PaymentProvider = {
    capabilities: {
      canReplayByOperationId: true,
      canPayOutToIndividuals: true,
      canRefundInFull: true,
      canHoldUntilPayout: true,
    },
    async create(input) {
      return execute({ ...input, kind: 'payment' })
    },
    async payout(input) {
      return execute({ ...input, kind: 'payout' })
    },
    async refund(input) {
      return execute({ ...input, kind: 'refund' })
    },
    async lookup(operationId) {
      const entry = entries.get(providerId(operationId))

      return entry ? structuredClone(entry.operation) : { status: 'not_found' }
    },
    verifyWebhook: webhooks.verify,
  }

  // Управление сценарием остаётся у теста, в сервис передаётся только provider.
  return {
    provider,
    settle(operationId: string, outcome: Outcome) {
      const entry = entries.get(providerId(operationId))

      if (!entry || !isPending(entry.operation)) {
        throw new Error('A pending operation is required')
      }

      entry.operation = simulate(entry.command, outcome, now())
    },
    webhook(operationId: string) {
      const entry = entries.get(providerId(operationId))

      if (!entry || isPending(entry.operation)) {
        throw new Error('A completed operation is required')
      }

      return webhooks.issue({
        eventId: 'event-' + operationId,
        operation: entry.operation,
      })
    },
  }
}
