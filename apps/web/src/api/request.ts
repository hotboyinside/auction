import type { ApiPath } from '../constants/apiRoutes'
import { httpTimeouts } from '../constants/timing'

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown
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

  constructor(
    readonly status: number,
    body: unknown,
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

export function createRequest(resolveUrl: (path: ApiPath) => ApiPath | URL) {
  return async function request<T = unknown>(
    path: ApiPath,
    { body, ...options }: RequestOptions = {},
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

    const signal = options.signal ?? AbortSignal.timeout(httpTimeouts.requestMs)
    let response: Response

    try {
      response = await fetch(url, {
        ...options,
        body: payload,
        headers,
        signal,
      })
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
      throw new ApiError(response.status, data)
    }

    return data as T
  }
}

export const request = createRequest((path) => path)
