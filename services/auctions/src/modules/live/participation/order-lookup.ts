import { internalApiErrorCodes } from '@auction/http'
import { orderLookupTimeoutMs } from '../../../constants/timing.js'

export type OrderLookupConfig = { origin: URL; token: string }

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const unavailable = {
  orderAvailability: 'temporarily_unavailable',
  orderId: null,
} as const

export function createOrderLookup(config?: OrderLookupConfig) {
  return async (outcomeId: string, buyerId: string, payBy: string) => {
    if (!config) {
      return unavailable
    }

    try {
      const response = await fetch(
        new URL('/internal/orders/lookup', config.origin),
        {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + config.token,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ outcomeId, buyerId }),
          redirect: 'error',
          signal: AbortSignal.timeout(orderLookupTimeoutMs),
        },
      )

      if (response.status === 404) {
        const problem: unknown = await response.json()

        if (
          problem &&
          typeof problem === 'object' &&
          'code' in problem &&
          problem.code === internalApiErrorCodes.orderNotFound
        ) {
          return { orderAvailability: 'preparing', orderId: null } as const
        }

        return unavailable
      }

      if (response.status !== 200) {
        await response.body?.cancel()

        return unavailable
      }

      const order: unknown = await response.json()

      if (
        order &&
        typeof order === 'object' &&
        'orderId' in order &&
        typeof order.orderId === 'string' &&
        uuid.test(order.orderId) &&
        'payBy' in order &&
        order.payBy === payBy
      ) {
        return {
          orderAvailability: 'available',
          orderId: order.orderId,
        } as const
      }
    } catch {
      // Ошибки транспорта и чтения ответа не меняют подтверждённый итог.
      // Не передаём тело ответа, токен или сетевую ошибку в публичный API.
      return unavailable
    }

    return unavailable
  }
}
