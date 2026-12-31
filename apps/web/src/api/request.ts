import { apiErrorCodes } from '@auction/api-client/error-codes'
import { apiRoutes, type ApiPath } from '../constants/apiRoutes'
import { httpTimeouts, maxRetryAfterSeconds } from '../constants/timing'

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown
  requiresSession?: boolean
}

type RequestFailure = 'network' | 'timeout' | 'aborted' | 'invalid_response'

const failureMessages: Record<RequestFailure, string> = {
  network: 'API connection failed',
  timeout: 'API request timed out',
  aborted: 'API request was cancelled',
  invalid_response: 'API returned an invalid JSON response',
}

export class RequestError extends Error {
  constructor(
    readonly kind: RequestFailure,
    cause: unknown,
  ) {
    super(failureMessages[kind], { cause })
    this.name = 'RequestError'
  }
}

export class ApiError extends Error {
  readonly code: string
  readonly detail?: string
  readonly requestId?: string
  readonly retryAfterSeconds?: number

  constructor(
    readonly status: number,
    body: unknown,
    headers?: Headers,
  ) {
    const problem =
      body !== null && typeof body === 'object'
        ? (body as Record<string, unknown>)
        : {}

    const detail =
      typeof problem.detail === 'string' ? problem.detail : undefined

    super(detail ?? 'API request failed with status ' + status)
    this.name = 'ApiError'
    this.code =
      typeof problem.code === 'string' ? problem.code : 'REQUEST_FAILED'
    this.detail = detail
    this.requestId =
      typeof problem.requestId === 'string' ? problem.requestId : undefined

    const retryAfter = headers?.get('Retry-After')

    if (retryAfter && /^[0-9]+$/.test(retryAfter)) {
      const seconds = Number(retryAfter)

      if (seconds >= 1 && seconds <= maxRetryAfterSeconds) {
        this.retryAfterSeconds = seconds
      }
    }
  }
}

function transportError(error: unknown, signal: AbortSignal) {
  if (!signal.aborted) {
    return new RequestError('network', error)
  }

  const reason = signal.reason
  const isTimeout =
    reason instanceof DOMException && reason.name === 'TimeoutError'

  return new RequestError(isTimeout ? 'timeout' : 'aborted', error)
}

async function send<T>(
  url: ApiPath | URL,
  options: RequestInit,
): Promise<T | undefined> {
  const signal = options.signal ?? AbortSignal.timeout(httpTimeouts.requestMs)
  let response: Response

  try {
    response = await fetch(url, { ...options, signal })
  } catch (error) {
    throw transportError(error, signal)
  }

  if (response.status === 204) {
    return undefined
  }

  let data: unknown

  try {
    data = await response.json()
  } catch (error) {
    if (signal.aborted) {
      throw transportError(error, signal)
    }

    if (response.ok) {
      throw new RequestError('invalid_response', error)
    }
  }

  if (!response.ok) {
    throw new ApiError(response.status, data, response.headers)
  }

  return data as T
}

async function waitForRefresh(refresh: Promise<void>, signal: AbortSignal) {
  let onAbort: (() => void) | undefined

  try {
    const cancellation = new Promise<never>((_, reject) => {
      onAbort = () => reject(transportError(signal.reason, signal))
      signal.addEventListener('abort', onAbort, { once: true })

      if (signal.aborted) {
        onAbort()
      }
    })

    await Promise.race([refresh, cancellation])
  } finally {
    if (onAbort) {
      signal.removeEventListener('abort', onAbort)
    }
  }
}

export function createRequest(
  resolveUrl: (path: ApiPath) => ApiPath | URL,
  refreshSession?: () => Promise<void>,
) {
  let refresh: Promise<void> | undefined
  let sessionVersion = 0

  return async function request<T = unknown>(
    path: ApiPath,
    { body, requiresSession, ...options }: RequestOptions = {},
  ): Promise<T | undefined> {
    const url = resolveUrl(path)
    const headers = new Headers(options.headers)

    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json, application/problem+json')
    }

    const payload = body === undefined ? undefined : JSON.stringify(body)

    if (payload !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json')
    }

    const { signal } = options
    const init = { ...options, body: payload, headers }
    const versionAtSend = sessionVersion
    const isSessionReadRequest =
      path === apiRoutes.auth.session &&
      (!options.method || options.method.toUpperCase() === 'GET')

    try {
      return await send<T>(url, init)
    } catch (error) {
      if (
        !refreshSession ||
        !(requiresSession ?? isSessionReadRequest) ||
        (path === apiRoutes.auth.session && !isSessionReadRequest) ||
        options.credentials === 'omit' ||
        !(error instanceof ApiError) ||
        error.status !== 401 ||
        error.code !== apiErrorCodes.sessionRequired
      ) {
        throw error
      }
    }

    if (signal?.aborted) {
      throw transportError(signal.reason, signal)
    }

    if (versionAtSend === sessionVersion) {
      refresh ??= refreshSession()
        .then(() => {
          sessionVersion++
        })
        .finally(() => {
          refresh = undefined
        })

      await (signal ? waitForRefresh(refresh, signal) : refresh)
    }

    if (signal?.aborted) {
      throw transportError(signal.reason, signal)
    }

    return send<T>(url, init)
  }
}

export const request = createRequest(
  (path) => path,
  async () => {
    await send(apiRoutes.auth.session, {
      method: 'POST',
    })
  },
)
