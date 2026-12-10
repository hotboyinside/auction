export const rabbitExchanges = {
  orders: 'auction.orders',
  money: 'auction.money',
  emailOtp: 'auction.email.otp',
  emailNotifications: 'auction.email.notifications',
  quarantine: 'auction.quarantine',
} as const

export const rabbitEventTypes = {
  lotWon: 'lot.won',
  paymentExecute: 'payment.execute',
  paymentReconcile: 'payment.reconcile',
  otpSend: 'otp.send',
  notificationSend: 'notification.send',
} as const

export type EventEnvelope = {
  id: string
  type: string
  version: 1
  occurredAt: string
  payload: Record<string, unknown>
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false
  }

  const prototype = Object.getPrototypeOf(value)

  return prototype === Object.prototype || prototype === null
}

function isJsonText(value: string) {
  // PostgreSQL jsonb отклоняет нулевой символ и одиночные суррогаты.
  return !value.includes('\u0000') && !/[\uD800-\uDFFF]/u.test(value)
}

function isJsonValue(value: unknown): boolean {
  if (typeof value === 'string') {
    return isJsonText(value)
  }

  if (typeof value === 'number') {
    return Number.isFinite(value)
  }

  if (value === null || typeof value === 'boolean') {
    return true
  }

  if (Array.isArray(value)) {
    return value.every(isJsonValue)
  }

  return (
    isJsonRecord(value) &&
    Object.entries(value).every(
      ([key, item]) => isJsonText(key) && isJsonValue(item),
    )
  )
}

export function readEventEnvelope(value: unknown): EventEnvelope | undefined {
  if (!value || typeof value !== 'object') {
    return
  }

  const { id, type, version, occurredAt, payload } = value as Record<
    string,
    unknown
  >

  if (
    typeof id !== 'string' ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ||
    typeof type !== 'string' ||
    !/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+$/.test(type) ||
    type.length > 255 ||
    version !== 1 ||
    typeof occurredAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(occurredAt) ||
    !Number.isFinite(Date.parse(occurredAt)) ||
    new Date(occurredAt).toISOString() !== occurredAt ||
    !isJsonRecord(payload) ||
    !isJsonValue(payload)
  ) {
    return
  }

  return {
    id,
    type,
    version,
    occurredAt,
    payload,
  }
}
