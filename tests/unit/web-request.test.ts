import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ApiError,
  createRequest,
  request,
} from '../../apps/web/src/api/request.js'
import { apiRoutes } from '../../apps/web/src/constants/apiRoutes.js'

const path = apiRoutes.auctions.snapshot('lot/one')

test('web clients resolve browser and server URLs and use the expected signals', async (context) => {
  const snapshot = { auctionVersion: 12 }
  const fetchStub: typeof fetch = async () => Response.json(snapshot)
  const calls = context.mock.method(globalThis, 'fetch', fetchStub)
  const origin = 'http://auctions:3001'
  const serverRequest = createRequest((path) => new URL(path, origin))
  const signal = new AbortController().signal
  const defaultSignal = new AbortController().signal
  const timeout = context.mock.method(
    AbortSignal,
    'timeout',
    () => defaultSignal,
  )

  assert.deepEqual(await request<typeof snapshot>(path), snapshot)
  await serverRequest(path, { cache: 'no-store', signal })

  const browserCall = calls.mock.calls[0]?.arguments
  const serverCall = calls.mock.calls[1]?.arguments
  assert.equal(browserCall?.[0], '/api/v1/auctions/lot%2Fone/snapshot')
  assert.equal(browserCall?.[1]?.signal, defaultSignal)
  assert.deepEqual(
    timeout.mock.calls.map((call) => call.arguments),
    [[2500]],
  )
  assert.equal(String(serverCall?.[0]), origin + path)
  assert.equal(serverCall?.[1]?.cache, 'no-store')
  assert.equal(serverCall?.[1]?.signal, signal)
  assert.match(
    new Headers(browserCall?.[1]?.headers).get('Accept') ?? '',
    /application\/json/,
  )
})

test('web request serializes JSON and returns the object from a created response', async (context) => {
  const listing = { id: 'listing-1', title: 'Винтажная камера' }
  const fetchStub: typeof fetch = async () =>
    Response.json(listing, { status: 201 })

  const calls = context.mock.method(globalThis, 'fetch', fetchStub)
  const body = { title: listing.title }
  const result = await request<typeof listing>('/api/v1/seller/listings', {
    method: 'POST',
    body,
  })

  const options = calls.mock.calls[0]?.arguments[1]
  assert.deepEqual(result, listing)
  assert.equal(options?.method, 'POST')
  assert.equal(options?.body, JSON.stringify(body))
  assert.equal(
    new Headers(options?.headers).get('Content-Type'),
    'application/json',
  )
})

test('web request treats 204 as success without reading a body', async (context) => {
  const response = new Response(null, { status: 204 })
  const parse = context.mock.method(response, 'json')
  context.mock.method(globalThis, 'fetch', async () => response)

  const result = await request<void>('/api/v1/me/session', {
    method: 'DELETE',
  })

  assert.equal(result, undefined)
  assert.equal(parse.mock.callCount(), 0)
})

test('web request reports an empty 201 as an invalid response', async (context) => {
  context.mock.method(
    globalThis,
    'fetch',
    async () => new Response(null, { status: 201 }),
  )

  await assert.rejects(request(path), {
    name: 'RequestError',
    kind: 'invalid_response',
  })
})

test('web request exposes the standard problem fields', async (context) => {
  const response = Response.json(
    {
      code: 'RATE_LIMITED',
      title: 'Too many requests',
      detail: 'Try again after the interval specified in Retry-After.',
      requestId: 'request-1',
    },
    {
      status: 429,
      headers: {
        'Content-Type': 'application/problem+json',
      },
    },
  )

  context.mock.method(globalThis, 'fetch', async () => response)

  await assert.rejects(request(path), (error) => {
    assert.ok(error instanceof ApiError)
    assert.equal(error.status, 429)
    assert.equal(error.code, 'RATE_LIMITED')
    assert.equal(
      error.detail,
      'Try again after the interval specified in Retry-After.',
    )
    assert.equal(error.requestId, 'request-1')

    return true
  })
})

test('web request distinguishes a proxy error from an invalid successful response', async (context) => {
  const fetchStub: typeof fetch = async () =>
    new Response('<html>Bad gateway</html>', { status: 502 })

  const fetchMock = context.mock.method(globalThis, 'fetch', fetchStub)

  await assert.rejects(request(path), {
    name: 'ApiError',
    status: 502,
    code: 'REQUEST_FAILED',
  })
  fetchMock.mock.mockImplementation(async () => new Response('broken JSON'))
  await assert.rejects(request(path), {
    name: 'RequestError',
    kind: 'invalid_response',
  })
})

test('web request distinguishes network failure, cancellation and timeout', async (context) => {
  const fetchStub: typeof fetch = async () => {
    throw new TypeError('fetch failed')
  }

  context.mock.method(globalThis, 'fetch', fetchStub)

  const cancelled = new AbortController()
  cancelled.abort()
  const expired = new AbortController()
  expired.abort(new DOMException('Timed out', 'TimeoutError'))

  await assert.rejects(request(path), { name: 'RequestError', kind: 'network' })
  await assert.rejects(request(path, { signal: cancelled.signal }), {
    name: 'RequestError',
    kind: 'aborted',
  })
  await assert.rejects(request(path, { signal: expired.signal }), {
    name: 'RequestError',
    kind: 'timeout',
  })
})
