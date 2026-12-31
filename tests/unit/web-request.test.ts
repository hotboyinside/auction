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
        'Retry-After': '37',
      },
    },
  )

  context.mock.method(globalThis, 'fetch', async () => response)

  await assert.rejects(request(path), (error) => {
    assert.ok(error instanceof ApiError)
    assert.equal(error.status, 429)
    assert.equal(error.code, 'RATE_LIMITED')
    assert.equal(error.retryAfterSeconds, 37)
    assert.equal(
      error.detail,
      'Try again after the interval specified in Retry-After.',
    )
    assert.equal(error.requestId, 'request-1')

    return true
  })
})

test('only Retry-After seconds within the API range are exposed', async (context) => {
  const headers = new Headers()
  context.mock.method(globalThis, 'fetch', async () =>
    Response.json({ code: 'SERVICE_UNAVAILABLE' }, { status: 503, headers }),
  )

  for (const value of [
    null,
    '',
    '0',
    '-1',
    '1.5',
    '2s',
    '1e2',
    '3601',
    '1',
    '3600',
  ]) {
    if (value !== null) {
      headers.set('Retry-After', value)
    }

    await assert.rejects(request(path), (error) => {
      assert.ok(error instanceof ApiError)
      const expected =
        value === '1' || value === '3600' ? Number(value) : undefined

      assert.equal(error.retryAfterSeconds, expected, String(value))

      return true
    })
  }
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

test('protected browser requests share refresh and retry with the original command', async (context) => {
  const sessionRequired = () =>
    Response.json({ code: 'SESSION_REQUIRED' }, { status: 401 })

  let completeRefresh: (() => void) | undefined
  const refreshResponse = new Promise<void>((resolve) => {
    completeRefresh = resolve
  })

  let rejected = 0

  const calls = context.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === apiRoutes.auth.session && init?.method === 'POST') {
      await refreshResponse

      return Response.json({ userId: 'buyer' })
    }

    rejected++

    if (rejected <= 2) {
      return sessionRequired()
    }

    return Response.json({ accepted: true })
  })

  const body = { amount: 3000 }
  const command = request('/api/v1/bids/sample', {
    method: 'PUT',
    body,
    requiresSession: true,
    headers: { 'Idempotency-Key': 'bid-request-1' },
  })

  const reading = request(apiRoutes.auth.session)
  body.amount = 5000
  setImmediate(() => completeRefresh?.())

  assert.deepEqual(await Promise.all([command, reading]), [
    { accepted: true },
    { accepted: true },
  ])
  const refreshCalls = calls.mock.calls.filter(
    ({ arguments: [url, init] }) =>
      url === apiRoutes.auth.session && init?.method === 'POST',
  )

  const commandCalls = calls.mock.calls.filter(
    ({ arguments: [url] }) => url === '/api/v1/bids/sample',
  )

  assert.equal(refreshCalls.length, 1)
  assert.equal(commandCalls.length, 2)

  for (const {
    arguments: [, init],
  } of commandCalls) {
    assert.equal(init?.body, '{"amount":3000}')
    assert.equal(
      new Headers(init?.headers).get('Idempotency-Key'),
      'bid-request-1',
    )
  }
})

test('refresh and retry still run after the first request exhausts its timeout', async (context) => {
  const timers: AbortController[] = []
  const timeout = context.mock.method(AbortSignal, 'timeout', () => {
    const timer = new AbortController()
    timers.push(timer)

    return timer.signal
  })

  const calls = context.mock.method(globalThis, 'fetch', async (_url, init) => {
    if (init?.method === 'POST') {
      timers[0]?.abort(new DOMException('Timed out', 'TimeoutError'))

      return Response.json({ userId: 'buyer' })
    }

    if (init?.signal === timers[0]?.signal) {
      return Response.json({ code: 'SESSION_REQUIRED' }, { status: 401 })
    }

    init?.signal?.throwIfAborted()

    return Response.json({ userId: 'buyer' })
  })

  assert.deepEqual(await request(apiRoutes.auth.session, { method: 'get' }), {
    userId: 'buyer',
  })
  assert.equal(timers[0]?.signal.aborted, true)
  assert.deepEqual(
    timeout.mock.calls.map(({ arguments: args }) => args),
    [[2500], [2500], [2500]],
  )
  assert.deepEqual(
    calls.mock.calls.map(({ arguments: [, init] }) => init?.signal),
    timers.map(({ signal }) => signal),
  )
  assert.deepEqual(
    calls.mock.calls.map(({ arguments: [, init] }) => init?.method),
    ['get', 'POST', 'get'],
  )
})

test('only session-required protected browser responses trigger recovery and retry at most once', async (context) => {
  const sessionRequired = () =>
    Response.json({ code: 'SESSION_REQUIRED' }, { status: 401 })

  const calls = context.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === apiRoutes.auth.session && init?.method === 'POST') {
      return Response.json({ userId: 'buyer' })
    }

    return sessionRequired()
  })

  const serverRequest = createRequest(
    (path) => new URL(path, 'http://auctions:3001'),
  )

  await assert.rejects(request(path), { status: 401, code: 'SESSION_REQUIRED' })
  await assert.rejects(serverRequest(apiRoutes.auth.session), { status: 401 })
  await assert.rejects(request(apiRoutes.auth.session), { status: 401 })

  assert.deepEqual(
    calls.mock.calls.map(({ arguments: [url, init] }) => [
      String(url),
      init?.method,
    ]),
    [
      [path, undefined],
      ['http://auctions:3001' + apiRoutes.auth.session, undefined],
      [apiRoutes.auth.session, undefined],
      [apiRoutes.auth.session, 'POST'],
      [apiRoutes.auth.session, undefined],
    ],
  )
})

test('cancelled requests do not retry and a failed refresh reports the session error', async (context) => {
  const cancelled = new AbortController()
  let refreshStarted: (() => void) | undefined
  let finishRefresh: ((response: Response) => void) | undefined
  const refreshing = new Promise<void>((resolve) => {
    refreshStarted = resolve
  })

  const refreshResponse = new Promise<Response>((resolve) => {
    finishRefresh = resolve
  })

  const calls = context.mock.method(globalThis, 'fetch', async (_url, init) => {
    if (init?.method === 'POST') {
      refreshStarted?.()

      return refreshResponse
    }

    return Response.json({ code: 'SESSION_REQUIRED' }, { status: 401 })
  })

  const first = request(apiRoutes.auth.session, { signal: cancelled.signal })
  const second = request(apiRoutes.auth.session)
  const firstFailure = assert.rejects(first, {
    name: 'RequestError',
    kind: 'aborted',
  })

  const secondFailure = assert.rejects(second, {
    status: 401,
    code: 'SESSION_REQUIRED',
  })

  await refreshing
  cancelled.abort()
  await firstFailure
  finishRefresh?.(Response.json({ code: 'SESSION_REQUIRED' }, { status: 401 }))
  await secondFailure
  assert.equal(calls.mock.callCount(), 3)
})
