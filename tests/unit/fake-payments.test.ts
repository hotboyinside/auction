import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import { createFakePayments } from '../../services/deals/src/modules/payments/fake/fake-payments.js'
import type { PaymentInput } from '../../services/deals/src/modules/payments/port/payment-provider.js'

const payment: PaymentInput = {
  operationId: '50000000-0000-4000-8000-000000000001',
  orderId: '50000000-0000-4000-8000-000000000002',
  currency: 'RUB',
  amountMinor: 300_000 + 40_000,
}

const createdAt = Date.parse('2027-01-03T11:58:00Z')
const payBy = Date.parse('2027-01-03T12:00:00Z')

const originalProfile = process.env.NODE_ENV

beforeEach(() => {
  process.env.NODE_ENV = 'test'
})

afterEach(() => {
  if (originalProfile === undefined) {
    delete process.env.NODE_ENV
  } else {
    process.env.NODE_ENV = originalProfile
  }
})

test('fake payments require explicit development or test profiles', () => {
  assert.ok(createFakePayments().provider.capabilities.canReplayByOperationId)
  process.env.NODE_ENV = 'development'
  assert.ok(createFakePayments().provider.capabilities.canRefundInFull)
  process.env.NODE_ENV = 'production'
  assert.throws(() => createFakePayments(), /development or test/)
  process.env.NODE_ENV = 'staging'
  assert.throws(() => createFakePayments(), /NODE_ENV/)
  delete process.env.NODE_ENV
  assert.throws(() => createFakePayments(), /development or test/)
})

test('concurrent creates and replays share one immutable checkout and original expiry', async () => {
  let now = createdAt
  let calls = 0
  const { provider } = createFakePayments({
    now: () => now,
    scenarioFor: () => {
      calls += 1

      return 'checkout'
    },
  })

  const input = { ...payment }
  const [first, second] = await Promise.all([
    provider.create(input),
    provider.create(input),
  ])

  assert.deepEqual(first, second)
  assert.equal(first.status, 'requires_action')
  assert.match(first.action.url, /^https:\/\//)
  first.amountMinor = 1
  first.action.url = 'https://changed.example.test/'
  input.orderId = 'different'
  now = payBy
  assert.deepEqual(await provider.create(payment), second)
  assert.deepEqual(await provider.lookup(payment.operationId), second)
  assert.equal(calls, 1)
})

test('an operation ID cannot change amount, order or kind', async () => {
  const { provider } = createFakePayments()
  const original = await provider.create(payment)
  await assert.rejects(
    provider.create({ ...payment, amountMinor: 1 }),
    /reused/,
  )
  await assert.rejects(
    provider.create({ ...payment, orderId: 'other' }),
    /reused/,
  )
  await assert.rejects(
    provider.refund({ ...payment, providerPaymentId: 'other' }),
    /reused/,
  )
  assert.deepEqual(await provider.lookup(payment.operationId), original)
})

test('invalid amounts do not start an operation', async () => {
  const { provider } = createFakePayments()

  for (const amountMinor of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(
      provider.create({ ...payment, amountMinor }),
      /Invalid payment/,
    )
  }

  assert.deepEqual(await provider.lookup(payment.operationId), {
    status: 'not_found',
  })
})

test('lost response leaves the original success recoverable by lookup and webhook', async () => {
  const { provider, webhook } = createFakePayments({
    scenarioFor: () => 'lost_response',
  })

  assert.deepEqual(await provider.create(payment), {
    operationId: payment.operationId,
    status: 'unknown',
    reason: 'timeout',
  })
  const saved = await provider.lookup(payment.operationId)
  assert.equal(saved.status, 'succeeded')
  assert.deepEqual(await provider.create(payment), saved)
  const event = await provider.verifyWebhook(webhook(payment.operationId))
  assert.deepEqual(event?.operation, saved)
})

test('a provider refusal is terminal and does not become a timeout on replay', async () => {
  const { provider, settle } = createFakePayments({
    scenarioFor: () => 'declined',
  })

  const failure = await provider.create(payment)
  assert.equal(failure.status, 'failed')
  assert.equal(failure.failure.code, 'DECLINED')
  assert.throws(() => settle(payment.operationId, 'succeeded'), /pending/)
  assert.deepEqual(await provider.create(payment), failure)
})

test('the external checkout can outlive payBy and confirm the same operation later', async () => {
  let now = createdAt
  const { provider, settle, webhook } = createFakePayments({ now: () => now })
  const checkout = await provider.create(payment)
  assert.equal(checkout.status, 'requires_action')
  assert.ok(Date.parse(checkout.action.expiresAt) > payBy)
  assert.throws(() => webhook(payment.operationId), /completed/)
  now = payBy + 1
  settle(payment.operationId, 'succeeded')
  const result = await provider.lookup(payment.operationId)
  assert.equal(result.status, 'succeeded')
  assert.equal(result.providerOperationId, checkout.providerOperationId)
  assert.equal(result.updatedAt, new Date(now).toISOString())
  const first = webhook(payment.operationId)
  const event = await provider.verifyWebhook(first)
  assert.deepEqual(event?.operation, result)
  const duplicate = webhook(payment.operationId)
  assert.deepEqual(await provider.verifyWebhook(duplicate), event)
  assert.deepEqual(await provider.create(payment), result)
})

test('checkout expiry alone is not a provider rejection', async () => {
  let now = createdAt
  const { provider, settle } = createFakePayments({ now: () => now })
  const checkout = await provider.create(payment)
  assert.equal(checkout.status, 'requires_action')
  now = Date.parse(checkout.action.expiresAt)
  assert.deepEqual(await provider.lookup(payment.operationId), checkout)
  settle(payment.operationId, 'expired')
  const result = await provider.lookup(payment.operationId)
  assert.equal(result.status, 'expired')
  assert.equal(result.failure.code, 'EXPIRED')
})

test('webhook verification rejects changed bytes, missing signatures and foreign providers', async () => {
  const { provider, webhook } = createFakePayments({
    scenarioFor: () => 'succeeded',
  })

  await provider.create(payment)
  const original = webhook(payment.operationId)
  assert.equal(await provider.verifyWebhook({ ...original, headers: {} }), null)
  assert.equal(
    await createFakePayments().provider.verifyWebhook(original),
    null,
  )
  const changed = Buffer.from(
    original.rawBody.toString().replace('340000', '100'),
  )

  assert.equal(
    await provider.verifyWebhook({ ...original, rawBody: changed }),
    null,
  )
  assert.ok(await provider.verifyWebhook(original))
})

async function paidOrder(
  transfer:
    | 'succeeded'
    | 'lost_response'
    | 'processing'
    | 'amount_mismatch' = 'succeeded',
) {
  const fake = createFakePayments({
    scenarioFor: ({ kind }) => (kind === 'payment' ? 'succeeded' : transfer),
  })

  const paid = await fake.provider.create(payment)
  assert.equal(paid.status, 'succeeded')
  const refund = {
    ...payment,
    operationId: '50000000-0000-4000-8000-000000000003',
    providerPaymentId: paid.providerOperationId,
  }

  const payout = {
    ...refund,
    operationId: '50000000-0000-4000-8000-000000000004',
    payeeId: 'seller',
    amountMinor: 310_000,
  }

  return { ...fake, refund, payout }
}

test('refund must cover the entire payment including delivery, for the same order', async () => {
  const { provider, refund, payout } = await paidOrder()
  await assert.rejects(
    provider.refund({ ...refund, amountMinor: 300_000 }),
    /full refund/,
  )
  await assert.rejects(
    provider.refund({ ...refund, orderId: 'other' }),
    /confirmed payment/,
  )
  await assert.rejects(
    provider.payout({ ...payout, amountMinor: 340_001 }),
    /Invalid payout/,
  )
  const result = await provider.refund(refund)
  assert.equal(result.status, 'succeeded')
  assert.equal(result.amountMinor, 340_000)
  assert.deepEqual(await provider.refund(refund), result)
  await assert.rejects(
    provider.refund({ ...refund, operationId: 'duplicate' }),
    /already exists/,
  )
  await assert.rejects(provider.payout(payout), /already exists/)
})

test('a lost payout response cannot enable a competing refund or a second payout', async () => {
  const { provider, refund, payout } = await paidOrder('lost_response')
  const [result] = await Promise.all([
    provider.payout(payout),
    assert.rejects(provider.refund(refund), /already exists/),
  ])

  assert.equal(result.status, 'unknown')
  const saved = await provider.lookup(payout.operationId)
  assert.equal(saved.status, 'succeeded')
  assert.equal(saved.amountMinor, 310_000)
  assert.deepEqual(await provider.payout(payout), saved)
  await assert.rejects(
    provider.payout({ ...payout, payeeId: 'other' }),
    /reused/,
  )
  await assert.rejects(
    provider.payout({ ...payout, operationId: 'duplicate' }),
    /already exists/,
  )
})

test('a pending refund blocks a payout until the provider confirms a failure', async () => {
  const { provider, settle, refund, payout } = await paidOrder('processing')
  assert.equal((await provider.refund(refund)).status, 'processing')
  await assert.rejects(provider.payout(payout), /already exists/)
  settle(refund.operationId, 'declined')
  assert.equal((await provider.payout(payout)).status, 'processing')
})

test('a mismatched payment or refund must remain observable during reconciliation', async () => {
  const fake = createFakePayments({ scenarioFor: () => 'amount_mismatch' })
  const charge = await fake.provider.create(payment)
  assert.equal(charge.status, 'succeeded')
  assert.notEqual(charge.amountMinor, payment.amountMinor)
  const { provider, refund, payout, webhook } =
    await paidOrder('amount_mismatch')

  await assert.rejects(fake.provider.refund(refund), /confirmed payment/)
  const observed = await provider.refund(refund)
  assert.equal(observed.status, 'succeeded')
  assert.notEqual(observed.amountMinor, refund.amountMinor)
  const event = await provider.verifyWebhook(webhook(refund.operationId))
  assert.deepEqual(event?.operation, observed)
  assert.deepEqual(await provider.lookup(refund.operationId), observed)
  await assert.rejects(provider.payout(payout), /already exists/)
})
