import { requestLimits } from './limits.js'

// Формат email, который принимал Fastify (Ajv full). Домен в ASCII, включая Punycode.
const localPart = "[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+"
const domainLabel = '[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?'

export const emailField = {
  type: 'string',
  maxLength: 254,
  pattern: `^${localPart}(?:\\.${localPart})*@(?:${domainLabel}\\.)+${domainLabel}$`,
} as const

export const ifMatchField = {
  type: 'string',
  minLength: 1,
  maxLength: requestLimits.maxIfMatchLength,
} as const
export const paginationFields = {
  cursor: {
    type: 'string',
    minLength: 1,
    maxLength: requestLimits.maxCursorLength,
  },
  limit: { type: 'string', pattern: '^(?:[1-9]|[1-9][0-9]|100)$' },
} as const

export const emailCodeLength = 6
export const emailCodeField = {
  type: 'string',
  pattern: `^[0-9]{${emailCodeLength}}$`,
} as const

// Ставка с доставкой и следующий шаг должны независимо помещаться в AmountMinor.
export function areBidAmountsValid({
  amountMinor,
  bidStepMinor,
  deliveryPriceMinor,
}: {
  amountMinor: number
  bidStepMinor: number
  deliveryPriceMinor: number
}) {
  const remaining = Number.MAX_SAFE_INTEGER - amountMinor

  return (
    Number.isSafeInteger(amountMinor) &&
    amountMinor >= 0 &&
    Number.isSafeInteger(bidStepMinor) &&
    bidStepMinor > 0 &&
    bidStepMinor <= remaining &&
    Number.isSafeInteger(deliveryPriceMinor) &&
    deliveryPriceMinor >= 0 &&
    deliveryPriceMinor <= remaining
  )
}

export const recipientNameField = {
  type: 'string',
  minLength: 1,
  maxLength: 160,
} as const

export const recipientPhoneField = {
  type: 'string',
  minLength: 1,
  maxLength: 40,
} as const

export function isValidContactText(
  value: string,
  field: typeof recipientNameField | typeof recipientPhoneField,
) {
  return (
    value.trim().length >= field.minLength &&
    Array.from(value).length <= field.maxLength &&
    !value.includes('\u0000') &&
    !/[\uD800-\uDFFF]/u.test(value)
  )
}
