import type { FastifyInstance } from 'fastify'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'

const amountFields = new Set([
  'startPriceMinor',
  'bidStepMinor',
  'priceMinor',
  'amountMinor',
])

function isExactInteger(source: string) {
  const [mantissa = '', exponent = '0'] = source.toLowerCase().split('e')
  const [whole = '', fraction = ''] = mantissa.split('.')
  const decimalPlaces = fraction.length - Number(exponent)

  return (
    decimalPlaces <= 0 ||
    !/[1-9]/.test((whole + fraction).slice(-decimalPlaces))
  )
}

function validateMonetaryAmounts(body: string) {
  // Node сохраняет исходную запись числа в source, даже если Number уже округлил его.
  JSON.parse(
    body,
    (key: string, value: unknown, context?: { source: string }) => {
      if (
        amountFields.has(key) &&
        typeof value === 'number' &&
        (!Number.isSafeInteger(value) ||
          !context ||
          !isExactInteger(context.source))
      ) {
        throw new HttpProblem(
          400,
          apiErrorCodes.invalidRequest,
          'Monetary amounts must be exact safe integers in kopecks',
        )
      }

      return value
    },
  )
}

export function registerMonetaryJsonParser(app: FastifyInstance) {
  const parseJson = app.getDefaultJsonParser('error', 'error')
  app.removeContentTypeParser('application/json')
  app.addContentTypeParser<string>(
    'application/json',
    { parseAs: 'string' },
    (request, body, done) => {
      void parseJson(request, body, (error, parsed) => {
        if (error) {
          done(error)

          return
        }

        try {
          validateMonetaryAmounts(body)
        } catch (validationError) {
          done(
            validationError instanceof HttpProblem
              ? validationError
              : new HttpProblem(
                  400,
                  apiErrorCodes.invalidRequest,
                  'Invalid JSON body',
                ),
          )

          return
        }

        done(null, parsed)
      })
    },
  )
}
