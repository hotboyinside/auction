import { createHmac, timingSafeEqual } from 'node:crypto'

export function hmac(secret: string, value: string) {
  return createHmac('sha256', secret).update(value).digest()
}

export function emailCodeDigest(
  secret: string,
  challengeId: string,
  code: string,
) {
  return hmac(secret, 'email-otp:' + challengeId + ':' + code).toString('hex')
}

export function equalCredentials(actual: string, expected: string) {
  const actualBytes = Buffer.from(actual)
  const expectedBytes = Buffer.from(expected)

  return (
    actualBytes.length === expectedBytes.length &&
    timingSafeEqual(actualBytes, expectedBytes)
  )
}

export function readCookie(header: string | undefined, name: string) {
  const prefix = name + '='
  const values = header
    ?.split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix))

  if (values?.length === 1) {
    return values[0]?.slice(prefix.length)
  }
}
