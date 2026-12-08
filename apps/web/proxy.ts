import { NextResponse, type NextRequest } from 'next/server'
import { readWebConfig } from './src/config/env'
import { internalApiRoutes } from './src/constants/apiRoutes'
import { httpTimeouts } from './src/constants/timing'

export async function proxy(request: NextRequest) {
  const response = NextResponse.next()
  const { apiOrigin } = readWebConfig()

  if (request.method !== 'GET' || !apiOrigin) {
    return response
  }

  const cookie = request.headers.get('cookie')

  try {
    const bootstrap = await fetch(
      new URL(internalApiRoutes.guestContext, apiOrigin),
      {
        method: 'POST',
        headers: cookie ? { cookie } : undefined,
        cache: 'no-store',
        signal: AbortSignal.timeout(httpTimeouts.guestBootstrapMs),
      },
    )

    const setCookie = bootstrap.headers.get('set-cookie')

    if (bootstrap.ok && setCookie) {
      response.headers.set('Set-Cookie', setCookie)
      response.headers.set('Cache-Control', 'private, no-store')
    }
  } catch {
    // Витрина доступна при временном сбое выдачи гостевого контекста.
  }

  return response
}

export const config = {
  matcher: [
    {
      source: '/',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
    {
      source: '/:section(auctions|lots)/:path*',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
}
