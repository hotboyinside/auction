import { randomInt, randomUUID } from 'node:crypto'
import { hmac } from '@auction/http'
import { createOtpCipher } from './otp-cipher.js'
import {
  emailChallengeTiming,
  millisecondsPerSecond,
} from '../../../constants/timing.js'

import { emailCodeDigest } from '../utils/credentials.js'
import {
  createGuestContext,
  guestContextNeedsRefresh,
} from '../guest-context.js'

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
  enqueue: (
    challengeId: string,
    encryptedCode: string,
    createdAt: Date,
  ) => Promise<void>
}

export type EmailChallengeStore = {
  withRequest: <T>(
    input: ChallengeInput,
    operation: (transaction: ChallengeTransaction, now: Date) => Promise<T>,
  ) => Promise<T>
}

export function createEmailChallengeService(
  store: EmailChallengeStore,
  { origin, secret }: { origin: string; secret: string },
) {
  const { encryptCode } = createOtpCipher(secret)

  return {
    ...createGuestContext({ origin, secret }),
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
          const codeDigest = emailCodeDigest(secret, challenge.id, code)

          await transaction.insert(challenge, now, codeDigest)
          await transaction.enqueue(
            challenge.id,
            encryptCode(challenge.id, code),
            now,
          )

          return { kind: 'accepted', challenge } as const
        },
      )
    },
  }
}
