import { createHmac, timingSafeEqual } from 'node:crypto'

export function hmac(secret: string, value: string) {
  return createHmac('sha256', secret).update(value).digest()
}

export function equalCredentials(actual: string, expected: string) {
  const actualBytes = Buffer.from(actual)
  const expectedBytes = Buffer.from(expected)

  return (
    actualBytes.length === expectedBytes.length &&
    timingSafeEqual(actualBytes, expectedBytes)
  )
}
