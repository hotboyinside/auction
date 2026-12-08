import {
  createCipheriv,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto'
import {
  emailChallengeTiming,
  millisecondsPerSecond,
} from '../../../constants/timing.js'

const guestCookieName = 'auction-guest'
const guestTokenPattern = /^([a-f0-9-]{36})\.(\d{10})\.([A-Za-z0-9_-]{43})$/

type Challenge = {
  id: string
  email: string
  returnTo: string | null
  expiresAt: Date
  resendAfter: Date
}

type ChallengeInput = {
  guestId: string
  requestKey: string
  email: string
  returnTo: string | null
  clientScope: string
}

type ChallengeTransaction = {
  find: () => Promise<Challenge | undefined>
  recent: (since: Date) => Promise<{
    guestCount: number
    emailCount: number
    clientCount: number
    emailResendAfter: Date | null
  }>
  insert: (
    challenge: Challenge,
    createdAt: Date,
    codeDigest: string,
  ) => Promise<void>
  enqueue: (challengeId: string, encryptedCode: string) => Promise<void>
}

export type EmailChallengeStore = {
  withRequest: <T>(
    input: ChallengeInput,
    operation: (transaction: ChallengeTransaction, now: Date) => Promise<T>,
  ) => Promise<T>
}

function guestContextNeedsRefresh(expiresAtMs: number, nowMs: number) {
  return expiresAtMs < nowMs + emailChallengeTiming.challengeLifetimeMs
}

function hmac(secret: string, value: string) {
  return createHmac('sha256', secret).update(value).digest()
}

export function createEmailChallengeService(
  store: EmailChallengeStore,
  { origin, secret }: { origin: string; secret: string },
) {
  const outboxKey = hmac(secret, 'email-otp-outbox-key')

  function encryptCode(challengeId: string, code: string) {
    const nonce = randomBytes(12)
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

  function guestFromCookie(cookie: string | undefined) {
    const values = cookie
      ?.split(';')
      .map((pair) => pair.trim())
      .filter((pair) => pair.startsWith(guestCookieName + '='))

    const [guestCookie] = values ?? []

    if (!guestCookie || values?.length !== 1) {
      return undefined
    }

    const match = guestTokenPattern.exec(
      guestCookie.slice(guestCookieName.length + 1),
    )

    if (!match) {
      return undefined
    }

    const [, id, expiresAt, signature] = match

    if (!id || !expiresAt || !signature) {
      return undefined
    }

    const expiresAtMs = Number(expiresAt) * millisecondsPerSecond
    const expected = hmac(secret, 'guest:' + id + '.' + expiresAt)

    if (
      expiresAtMs <= Date.now() ||
      !timingSafeEqual(expected, Buffer.from(signature, 'base64url'))
    ) {
      return undefined
    }

    return { id, expiresAtMs }
  }

  function newGuestCookie(id: string = randomUUID()) {
    const expiresAt =
      Math.floor(Date.now() / millisecondsPerSecond) +
      emailChallengeTiming.guestLifetimeSeconds

    const token = id + '.' + expiresAt
    const signature = hmac(secret, 'guest:' + token).toString('base64url')
    const secure = origin.startsWith('https:') ? '; Secure' : ''

    return (
      guestCookieName +
      '=' +
      token +
      '.' +
      signature +
      '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
      emailChallengeTiming.guestLifetimeSeconds +
      secure
    )
  }

  return {
    guestFromCookie,
    newGuestCookie,
    cookieForPage(cookie: string | undefined) {
      const guest = guestFromCookie(cookie)

      if (!guest || guestContextNeedsRefresh(guest.expiresAtMs, Date.now())) {
        return newGuestCookie(guest?.id)
      }
    },
    isAllowedOrigin: (value: string | undefined) => value === origin,
    async requestChallenge(
      input: Omit<ChallengeInput, 'clientScope'> & {
        clientIp: string
        guestExpiresAtMs: number
      },
    ) {
      const { clientIp, guestExpiresAtMs, ...request } = input
      const email = request.email.toLowerCase()
      const clientScope = hmac(secret, 'auth-rate:' + clientIp).toString('hex')

      return store.withRequest(
        { ...request, email, clientScope },
        async (transaction, now) => {
          const previous = await transaction.find()

          if (previous) {
            if (
              previous.email !== email ||
              previous.returnTo !== request.returnTo
            ) {
              return { kind: 'conflict' } as const
            }

            return { kind: 'accepted', challenge: previous } as const
          }

          if (guestContextNeedsRefresh(guestExpiresAtMs, now.getTime())) {
            return { kind: 'guestContextRefreshRequired' } as const
          }

          const recent = await transaction.recent(
            new Date(now.getTime() - emailChallengeTiming.rateWindowMs),
          )

          const cooldownMs =
            (recent.emailResendAfter?.getTime() ?? 0) - now.getTime()

          if (
            recent.guestCount >= 5 ||
            recent.emailCount >= 5 ||
            recent.clientCount >= 20
          ) {
            return {
              kind: 'limited',
              retryAfter:
                emailChallengeTiming.rateWindowMs / millisecondsPerSecond,
            } as const
          }

          if (cooldownMs > 0) {
            return {
              kind: 'limited',
              retryAfter: Math.ceil(cooldownMs / millisecondsPerSecond),
            } as const
          }

          const challenge = {
            id: randomUUID(),
            email,
            returnTo: request.returnTo,
            expiresAt: new Date(
              now.getTime() + emailChallengeTiming.challengeLifetimeMs,
            ),
            resendAfter: new Date(
              now.getTime() + emailChallengeTiming.resendIntervalMs,
            ),
          }

          const code = String(randomInt(1_000_000)).padStart(6, '0')
          const codeDigest = hmac(
            secret,
            'email-otp:' + challenge.id + ':' + code,
          ).toString('hex')

          await transaction.insert(challenge, now, codeDigest)
          await transaction.enqueue(
            challenge.id,
            encryptCode(challenge.id, code),
          )

          return { kind: 'accepted', challenge } as const
        },
      )
    },
  }
}
