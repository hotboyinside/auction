import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { hmac } from '../utils/credentials.js'

const nonceBytes = 12
const tagBytes = 16

export function createOtpCipher(secret: string) {
  const outboxKey = hmac(secret, 'email-otp-outbox-key')

  function encryptCode(challengeId: string, code: string) {
    const nonce = randomBytes(nonceBytes)
    const cipher = createCipheriv('aes-256-gcm', outboxKey, nonce)
    cipher.setAAD(Buffer.from(challengeId))
    const encrypted = Buffer.concat([
      cipher.update(code, 'utf8'),
      cipher.final(),
    ])

    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString(
      'base64url',
    )
  }

  function decryptCode(challengeId: string, encryptedCode: string) {
    const bytes = Buffer.from(encryptedCode, 'base64url')
    const cipher = createDecipheriv(
      'aes-256-gcm',
      outboxKey,
      bytes.subarray(0, nonceBytes),
    )

    cipher.setAAD(Buffer.from(challengeId))
    cipher.setAuthTag(bytes.subarray(nonceBytes, nonceBytes + tagBytes))

    return Buffer.concat([
      cipher.update(bytes.subarray(nonceBytes + tagBytes)),
      cipher.final(),
    ]).toString('utf8')
  }

  return { encryptCode, decryptCode }
}
