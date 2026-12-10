import assert from 'node:assert/strict'
import test from 'node:test'
import { buildApp as auctions } from '../../services/auctions/src/app.js'
import { getPostgresPool } from '../../services/auctions/src/plugins/postgres.js'
import { auctionLiveRoutes } from '../../services/auctions/src/routes/auction-live.routes.js'
import { buildApp as deals } from '../../services/deals/src/app.js'
import { auctionId, auctionPath } from '../fixture.js'

test('seller routes distinguish temporary database failures from internal errors', async (context) => {
  const app = auctions({
    databaseUrl: 'postgres://test@127.0.0.1:5432/auctions',
    emailChallenge: {
      origin: 'https://auction.example',
      secret: 'integration-test-secret-for-seller-routes',
    },
  })

  context.after(() => app.close())
  await app.ready()
  const path = '/api/v1/me/seller-profile'
  const headers = { cookie: '__Host-auction-session=' + 'a'.repeat(43) }
  const pool = getPostgresPool(app)

  for (const [error, statusCode, code] of [
    [
      Object.assign(new Error('database connection refused'), {
        code: 'ECONNREFUSED',
      }),
      503,
      'SERVICE_UNAVAILABLE',
    ],
    [
      Object.assign(new Error('database shut down'), { code: '57P01' }),
      503,
      'SERVICE_UNAVAILABLE',
    ],
    [new Error('Query read timeout'), 503, 'SERVICE_UNAVAILABLE'],
    [
      Object.assign(new Error('database schema mismatch'), { code: '42P01' }),
      500,
      'INTERNAL_ERROR',
    ],
    [new TypeError('unexpected internal details'), 500, 'INTERNAL_ERROR'],
  ] as const) {
    const query = context.mock.method(pool, 'query', async () => {
      throw error
    })

    try {
      const response = await app.inject({ url: path, headers })
      assert.equal(response.statusCode, statusCode)
      assert.match(
        response.headers['content-type'] ?? '',
        /^application\/problem\+json/,
      )
      assert.equal(response.headers['cache-control'], 'private, no-store')
      assert.equal(response.json().code, code)
      assert.ok(!response.body.includes(error.message))
    } finally {
      query.mock.restore()
    }
  }
})

test('both HTTP services reject malformed JSON bodies without modifying them', async (context) => {
  for (const buildApp of [auctions, deals]) {
    const app = buildApp()
    context.after(() => app.close())
    let calls = 0

    app.post(
      '/validation-example',
      {
        schema: {
          body: {
            type: 'object',
            properties: { amountMinor: { type: 'integer' } },
            required: ['amountMinor'],
            additionalProperties: false,
          },
        },
      },
      async () => ({ calls: ++calls }),
    )

    for (const payload of [
      { amountMinor: '3000' },
      { amountMinor: 3000, extra: true },
    ]) {
      const response = await app.inject({
        method: 'POST',
        url: '/validation-example',
        payload,
      })

      assert.equal(response.statusCode, 400)
      assert.match(
        response.headers['content-type'] ?? '',
        /^application\/problem\+json/,
      )
      const problem = response.json()
      assert.equal(problem.code, 'INVALID_REQUEST')
      assert.equal(problem.title, 'Request does not match the schema')
      assert.equal(problem.detail, 'Request does not match the schema')
      assert.equal(typeof problem.requestId, 'string')
    }

    assert.equal(calls, 0)
    const valid = await app.inject({
      method: 'POST',
      url: '/validation-example',
      payload: { amountMinor: 3000 },
    })

    assert.deepEqual(valid.json(), { calls: 1 })

    const missing = await app.inject('/missing')
    assert.equal(missing.statusCode, 404)
    assert.equal(missing.json().code, 'NOT_FOUND')
    assert.equal(missing.json().title, 'Route not found')
    assert.equal(missing.json().detail, 'Route not found')
  }
})

test('snapshot and SSE routes are absent when the foundation module is disabled', async (context) => {
  const app = auctions()
  context.after(() => app.close())

  for (const suffix of ['/snapshot', '/stream']) {
    const response = await app.inject(auctionPath + suffix)
    assert.equal(response.statusCode, 404)
    assert.equal(response.json().code, 'NOT_FOUND')
  }
})

test('snapshot returns an English problem for a missing auction', async (context) => {
  const app = auctions()
  app.register(auctionLiveRoutes, {
    repository: { findById: async () => undefined },
    snapshotUpdates: { subscribe: () => undefined },
  })

  context.after(() => app.close())

  const response = await app.inject(auctionPath + '/snapshot')
  const problem = response.json()
  assert.equal(response.statusCode, 404)
  assert.equal(problem.code, 'NOT_FOUND')
  assert.equal(problem.title, 'Auction not found')
  assert.equal(problem.detail, 'Auction not found')
  assert.equal(typeof problem.requestId, 'string')

  const stream = await app.inject(auctionPath + '/stream')
  const streamProblem = stream.json()
  assert.equal(stream.statusCode, 503)
  assert.equal(streamProblem.code, 'SERVICE_UNAVAILABLE')
  assert.equal(streamProblem.title, 'Auction stream is temporarily unavailable')
  assert.equal(
    streamProblem.detail,
    'Auction stream is temporarily unavailable',
  )
  assert.equal(typeof streamProblem.requestId, 'string')
})

test('snapshot routes validate input before opening an SSE subscription or reading storage', async (context) => {
  let reads = 0
  let subscriptions = 0
  let releases = 0
  const app = auctions()
  app.register(auctionLiveRoutes, {
    repository: {
      findById: async () => {
        reads += 1
        throw new Error('internal database details')
      },
    },
    snapshotUpdates: {
      subscribe: () => {
        subscriptions += 1

        return () => {
          releases += 1

          return true
        }
      },
    },
  })

  context.after(() => app.close())

  for (const response of [
    await app.inject('/api/v1/auctions/not-a-uuid/snapshot'),
    await app.inject('/api/v1/auctions/urn:uuid:' + auctionId + '/snapshot'),
    await app.inject('/api/v1/auctions/not-a-uuid/stream'),
    await app.inject({
      url: auctionPath + '/stream',
      headers: { 'last-event-id': 'x'.repeat(101) },
    }),
  ]) {
    assert.equal(response.statusCode, 400)
    assert.equal(response.json().code, 'INVALID_REQUEST')
    assert.equal(response.headers['cache-control'], 'no-store')
  }

  assert.equal(subscriptions, 0)
  assert.equal(reads, 0)

  const unavailable = await app.inject(auctionPath + '/stream')
  const problem = unavailable.json()
  assert.equal(unavailable.statusCode, 503)
  assert.equal(problem.code, 'SERVICE_UNAVAILABLE')
  assert.equal(problem.title, 'Auction snapshot is temporarily unavailable')
  assert.equal(problem.detail, 'Auction snapshot is temporarily unavailable')
  assert.equal(typeof problem.requestId, 'string')
  assert.doesNotMatch(unavailable.body, /internal database details/)
  assert.equal(subscriptions, 1)
  assert.equal(releases, 1)
  assert.equal(reads, 1)
})
