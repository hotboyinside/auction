import { randomUUID, timingSafeEqual } from 'node:crypto'
import { hmac } from '@auction/http'
import {
  emailChallengeTiming,
  millisecondsPerSecond,
} from '../../constants/timing.js'
import { readCookie } from './utils/credentials.js'

const guestCookieName = 'auction-guest'
const guestTokenPattern = /^([a-f0-9-]{36})\.(\d{10})\.([A-Za-z0-9_-]{43})$/

export function guestContextNeedsRefresh(expiresAtMs: number, nowMs: number) {
  return expiresAtMs < nowMs + emailChallengeTiming.challengeLifetimeMs
}

export function createGuestContext({
  origin,
  secret,
}: {
  origin: string
  secret: string
}) {
  function guestFromCookie(cookie: string | undefined) {
    const guestCookie = readCookie(cookie, guestCookieName)

    if (!guestCookie) {
      return undefined
    }

    const match = guestTokenPattern.exec(guestCookie)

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
  }
}
