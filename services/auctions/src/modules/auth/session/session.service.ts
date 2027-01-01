import { createHash, randomUUID } from 'node:crypto'
import {
  equalCredentials,
  hmac,
  type ActorRole,
  type SessionActor,
} from '@auction/http'
import type { PoolClient } from 'pg'
import { otpAttemptLimits } from '../../../constants/auth-limits.js'
import {
  millisecondsPerSecond,
  sessionTiming,
} from '../../../constants/timing.js'
import { emailCodeDigest, readCookie } from '../utils/credentials.js'
import type {
  Session,
  SessionRepository,
  SessionTokens,
} from './session.repository.js'

const accessCookie = '__Host-auction-session'
const refreshCookie = '__Secure-auction-refresh'
const accessPath = '/'
const refreshPath = '/api/v1/me/session'
const tokenPattern = /^[A-Za-z0-9_-]{43}$/

type TokenKind = 'access' | 'refresh' | 'legacy'

function tokenDigest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function cookie(name: string, value: string, path: string, expiresAt?: Date) {
  const expiry = expiresAt
    ? '; Expires=' + expiresAt.toUTCString()
    : '; Max-Age=0'

  return (
    name +
    '=' +
    value +
    '; Path=' +
    path +
    '; HttpOnly; Secure; SameSite=Lax' +
    expiry
  )
}

function digestFromCookie(header: string | undefined, name: string) {
  const token = readCookie(header, name)

  if (token && tokenPattern.test(token)) {
    return tokenDigest(token)
  }
}

function inGrace(start: Date | null, now: Date) {
  return (
    start !== null &&
    now.getTime() - start.getTime() < sessionTiming.refreshGraceMs
  )
}

export function createSessionService(
  repository: SessionRepository,
  secret: string,
) {
  function tokenFor(kind: TokenKind, id: string) {
    const scope = kind === 'legacy' ? 'session-token:' : 'session-' + kind + ':'

    return hmac(secret, scope + id).toString('base64url')
  }

  function newTokens(now: Date, sessionDeadline: Date, rotatedAt: Date | null) {
    const id = randomUUID()
    const accessExpiresAt = new Date(
      Math.min(
        now.getTime() + sessionTiming.accessLifetimeMs,
        sessionDeadline.getTime(),
      ),
    )

    return {
      id,
      accessExpiresAt,
      rotatedAt,
      accessDigest: tokenDigest(tokenFor('access', id)),
      refreshDigest: tokenDigest(tokenFor('refresh', id)),
    }
  }

  function csrfFor(id: string) {
    return hmac(secret, 'session-csrf:' + id).toString('base64url')
  }

  function actor(session: Session): SessionActor {
    const roles: ActorRole[] = ['buyer']

    if (session.isSeller) {
      roles.push('seller')
    }

    if (session.hasEditorMfa) {
      roles.push('editor')
    }

    return { userId: session.userId, roles, hasEditorMfa: session.hasEditorMfa }
  }

  function view(session: Session, returnTo: string | null) {
    const { userId, roles } = actor(session)

    return {
      userId,
      roles,
      csrfToken: csrfFor(session.id),
      returnTo,
    }
  }

  function confirmed(
    session: Session,
    returnTo: string | null,
    tokens?: SessionTokens,
  ) {
    const cookies = tokens
      ? [
          cookie(
            accessCookie,
            tokenFor('access', tokens.id),
            accessPath,
            tokens.accessExpiresAt,
          ),
          cookie(
            refreshCookie,
            tokenFor('refresh', tokens.id),
            refreshPath,
            session.expiresAt,
          ),
        ]
      : [
          cookie(
            accessCookie,
            tokenFor('legacy', session.id),
            accessPath,
            session.expiresAt,
          ),
          cookie(refreshCookie, '', refreshPath),
        ]

    return {
      kind: 'confirmed' as const,
      session: view(session, returnTo),
      cookies,
    }
  }

  async function current(
    cookieHeader: string | undefined,
    client?: PoolClient,
  ) {
    const digest = digestFromCookie(cookieHeader, accessCookie)

    if (digest) {
      return repository.findActiveSession(digest, 'access', client)
    }
  }

  function hasValidCsrf(session: Session, csrf: string | undefined) {
    return (
      typeof csrf === 'string' && equalCredentials(csrf, csrfFor(session.id))
    )
  }

  return {
    async issueEditorSession(
      email: string,
      assertionId: string,
      assertionDeadline: number,
    ) {
      return repository.withEditorInvitation(
        email,
        assertionId,
        async ({ now, issue }) => {
          if (assertionDeadline <= now.getTime()) {
            return
          }

          const expiresAt = new Date(now.getTime() + sessionTiming.lifetimeMs)
          const tokens = newTokens(now, expiresAt, null)
          const session = await issue({ id: randomUUID(), expiresAt }, tokens)

          if (session?.hasEditorMfa) {
            return confirmed(session, null, tokens)
          }
        },
      )
    },
    async confirm(challengeId: string, guestId: string, code: string) {
      return repository.withChallenge(
        challengeId,
        guestId,
        async ({
          challenge,
          now,
          recordFailure,
          findSession,
          createSession,
        }) => {
          if (!challenge) {
            return { kind: 'missing' } as const
          }

          if (challenge.expiresAt <= now) {
            return { kind: 'expired' } as const
          }

          if (
            challenge.failedAttempts >= otpAttemptLimits.verificationFailures
          ) {
            return {
              kind: 'limited',
              retryAfter: Math.ceil(
                (challenge.expiresAt.getTime() - now.getTime()) /
                  millisecondsPerSecond,
              ),
            } as const
          }

          const doesCodeMatch = equalCredentials(
            emailCodeDigest(secret, challenge.id, code),
            challenge.codeDigest,
          )

          if (!doesCodeMatch) {
            await recordFailure()

            return { kind: 'invalid' } as const
          }

          if (challenge.sessionId) {
            const session = await findSession(challenge.sessionId)

            return session
              ? confirmed(session, challenge.returnTo, session.tokens)
              : ({ kind: 'expired' } as const)
          }

          const expiresAt = new Date(now.getTime() + sessionTiming.lifetimeMs)
          const tokens = newTokens(now, expiresAt, null)
          const session = await createSession(
            challenge.email,
            { id: randomUUID(), expiresAt },
            tokens,
          )

          return confirmed(session, challenge.returnTo, tokens)
        },
      )
    },
    async refresh(cookieHeader: string | undefined) {
      const digest = digestFromCookie(cookieHeader, refreshCookie)

      if (digest) {
        return repository.withRefresh(
          digest,
          async ({
            session,
            presented,
            current: tokens,
            now,
            rotate,
            revoke,
          }) => {
            if (presented.usedAt && !inGrace(presented.usedAt, now)) {
              await revoke()

              return
            }

            if (presented.usedAt || inGrace(tokens.rotatedAt, now)) {
              return confirmed(session, null, tokens)
            }

            const next = newTokens(now, session.expiresAt, now)
            await rotate(next)

            return confirmed(session, null, next)
          },
        )
      }
    },
    current,
    async currentForLogout(cookieHeader: string | undefined) {
      const access = await current(cookieHeader)

      if (access) {
        return access
      }

      const digest = digestFromCookie(cookieHeader, refreshCookie)

      if (digest) {
        return repository.findActiveSession(digest, 'refresh')
      }
    },
    view,
    actor,
    hasValidCsrf,
    async end(session: Session, csrf: string | undefined) {
      if (!hasValidCsrf(session, csrf)) {
        return false
      }

      await repository.revoke(session.id)

      return true
    },
    expiredCookies: [
      cookie(accessCookie, '', accessPath),
      cookie(refreshCookie, '', refreshPath),
    ],
  }
}
