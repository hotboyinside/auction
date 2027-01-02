const maxEventTypeLength = 255
const lotWonLimits = {
  maxTitleLength: 140,
  maxContentsLength: 1500,
  maxCityNameLength: 100,
  maxAddressLength: 300,
} as const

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

function isId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)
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
    !isId(id) ||
    typeof type !== 'string' ||
    !/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+$/.test(type) ||
    type.length > maxEventTypeLength ||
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

export type LotWonEvent = EventEnvelope & {
  type: typeof rabbitEventTypes.lotWon
  payload: {
    outcomeId: string
    finalizedAt: string
    auctionId: string
    lotId: string
    title: string
    contents: string
    buyerId: string
    sellerId: string
    sellerAccountId: string
    lotPriceMinor: number
    currency: 'RUB'
    deliveryQuoteId: string
    deliveryPoint: { id: string; cityId: string; city: string; address: string }
    deliveryMinor: number
    totalMinor: number
  }
}

function isText(value: unknown, limit: number) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    Array.from(value).length <= limit
  )
}

function isMinor(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function readLotWonEvent(value: unknown): LotWonEvent | undefined {
  const event = readEventEnvelope(value)

  if (!event || event.type !== rabbitEventTypes.lotWon) {
    return
  }

  const sale = event.payload
  const point = sale.deliveryPoint

  if (
    sale.outcomeId !== event.id ||
    sale.finalizedAt !== event.occurredAt ||
    !isId(sale.auctionId) ||
    !isId(sale.lotId) ||
    !isId(sale.buyerId) ||
    !isId(sale.sellerId) ||
    !isId(sale.sellerAccountId) ||
    sale.buyerId === sale.sellerAccountId ||
    !isText(sale.title, lotWonLimits.maxTitleLength) ||
    !isText(sale.contents, lotWonLimits.maxContentsLength) ||
    !isId(sale.deliveryQuoteId) ||
    !isJsonRecord(point) ||
    Object.keys(point).length !== 4 ||
    !isId(point.id) ||
    !isId(point.cityId) ||
    !isText(point.city, lotWonLimits.maxCityNameLength) ||
    !isText(point.address, lotWonLimits.maxAddressLength) ||
    sale.currency !== 'RUB' ||
    !isMinor(sale.lotPriceMinor) ||
    sale.lotPriceMinor === 0 ||
    !isMinor(sale.deliveryMinor) ||
    !isMinor(sale.totalMinor) ||
    sale.totalMinor !== sale.lotPriceMinor + sale.deliveryMinor
  ) {
    return
  }

  return event as LotWonEvent
}
