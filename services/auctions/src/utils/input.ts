import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import type { ListingInput } from '../modules/listings/listings.schemas.js'

export function validation(message: string): never {
  throw new HttpProblem(422, apiErrorCodes.validationFailed, message)
}

export function validateListingAmounts(
  input: Pick<
    ListingInput,
    'startPriceMinor' | 'bidStepMinor' | 'destinations'
  >,
) {
  const remaining = Number.MAX_SAFE_INTEGER - input.startPriceMinor

  if (input.bidStepMinor > remaining) {
    validation('Starting price plus bid step exceeds the safe integer range')
  }

  if (input.destinations.some(({ priceMinor }) => priceMinor > remaining)) {
    validation('Starting price plus delivery exceeds the safe integer range')
  }
}

export function cleanText(value: string) {
  const cleaned = value.trim()

  if (!cleaned || /[\u0000\uD800-\uDFFF]/u.test(cleaned)) {
    return validation('Text must be non-empty and valid Unicode')
  }

  return cleaned
}
