import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type {
  ProviderEvent,
  ProviderWebhook,
} from '../port/payment-provider.js'

const signatureHeader = 'x-fake-payment-signature'

export function createFakeWebhooks() {
  const secret = randomBytes(32)

  function sign(rawBody: Buffer) {
    return createHmac('sha256', secret).update(rawBody).digest('base64url')
  }

  return {
    issue(event: ProviderEvent): ProviderWebhook {
      const rawBody = Buffer.from(JSON.stringify(event))

      return { rawBody, headers: { [signatureHeader]: sign(rawBody) } }
    },
    async verify({
      rawBody,
      headers,
    }: ProviderWebhook): Promise<ProviderEvent | null> {
      const signature = headers[signatureHeader]

      if (typeof signature !== 'string') {
        return null
      }

      const expected = Buffer.from(sign(rawBody))
      const provided = Buffer.from(signature)

      if (
        expected.length !== provided.length ||
        !timingSafeEqual(expected, provided)
      ) {
        return null
      }

      // Подписывать события может только этот экземпляр имитатора.
      return JSON.parse(rawBody.toString('utf8')) as ProviderEvent
    },
  }
}
