import assert from 'node:assert/strict'
import test from 'node:test'
import { buildApp } from '../../services/auctions/src/app.js'
import { readConfig } from '../../services/auctions/src/config.js'
import { getPostgresPool } from '../../services/auctions/src/plugins/postgres.js'
import { auctionId, auctionPath } from '../fixture.js'

test('public catalog validates guest requests before SQL and handles a database outage', async (context) => {
  const app = buildApp({
    databaseUrl: 'postgres://test@127.0.0.1:5432/auctions',
  })

  context.after(() => app.close())
  await app.ready()
  const query = context.mock.method(getPostgresPool(app), 'query', async () => {
    throw Object.assign(new Error('private database details'), {
      code: 'ECONNREFUSED',
    })
  })

  const auctions = '/api/v1/auctions'
  const lots = auctionPath + '/lots'
  const lot = '/api/v1/lots/' + auctionId

  async function checkProblem(url: string, status: number, code: string) {
    const response = await app.inject({ url })
    assert.equal(response.statusCode, status, url)
    assert.match(
      response.headers['content-type'] ?? '',
      /^application\/problem\+json/,
    )
    assert.match(response.headers['cache-control'] ?? '', /no-store/)
    assert.equal(response.json().code, code)
    assert.ok(!response.body.includes('private database details'))
  }

  for (const url of [
    auctions + '/bad-id',
    auctions + '/bad-id/lots',
    '/api/v1/lots/bad-id',
    auctions + '?status=draft',
    auctions + '?status=published',
    auctions + '?status=cancelled',
    auctions + '?status=completed',
    auctions + '?status=live&status=paused',
    lots + '?status=scheduled',
    lots + '?limit=0',
    auctions + '?limit=101',
    lots + '?cursor=',
    auctions + '?cursor=invalid',
    lots + '?cursor=' + 'x'.repeat(513),
  ]) {
    await checkProblem(url, 400, 'INVALID_REQUEST')
  }

  assert.equal(query.mock.callCount(), 0)

  for (const url of [
    auctions + '?limit=100',
    auctions + '?status=scheduled',
    auctions + '?status=live',
    auctions + '?status=paused',
    auctionPath,
    lots,
    lot,
    '/api/v1/categories',
  ]) {
    await checkProblem(url, 503, 'SERVICE_UNAVAILABLE')
  }
})

test('catalog cursors work across replicas without email authentication and reject a different key', async (context) => {
  const production = {
    NODE_ENV: 'production',
    AUCTIONS_DATABASE_URL: 'postgres://test@127.0.0.1:5432/auctions',
  }

  assert.throws(() => readConfig(production), /AUCTIONS_CATALOG_CURSOR_SECRET/)
  assert.throws(
    () =>
      readConfig({ ...production, AUCTIONS_CATALOG_CURSOR_SECRET: 'short' }),
    /AUCTIONS_CATALOG_CURSOR_SECRET/,
  )

  async function replica(key: string) {
    const config = readConfig({
      ...production,
      AUCTIONS_CATALOG_CURSOR_SECRET: key,
    })

    const app = buildApp({
      databaseUrl: config.databaseUrl,
      catalogCursorSecret: config.catalogCursorSecret,
    })

    context.after(() => app.close())
    await app.ready()
    const categories = [
      { id: auctionId, name: 'Книги', parentId: null },
      {
        id: '50000000-0000-4000-8000-000000000002',
        name: 'Часы',
        parentId: null,
      },
    ]

    context.mock.method(
      getPostgresPool(app),
      'query',
      async (_sql: string, params: unknown[]) => ({
        rows: params[0] === auctionId ? categories.slice(1) : categories,
      }),
    )

    return app
  }

  const key = 'catalog-cursor-secret-for-tests-only'
  const first = await replica(key)
  const response = await first.inject('/api/v1/categories?limit=1')
  assert.equal(response.statusCode, 200)
  const { nextCursor } = response.json().pagination
  assert.ok(nextCursor)
  const url = '/api/v1/categories?limit=1&cursor=' + nextCursor
  const second = await replica(key)
  const next = await second.inject(url)
  assert.equal(next.statusCode, 200)
  assert.equal(next.json().data[0].name, 'Часы')
  assert.equal(next.json().pagination.nextCursor, null)
  const other = await replica('another-catalog-cursor-secret-for-tests')
  assert.equal((await other.inject(url)).statusCode, 400)
  assert.equal(
    (await first.inject('/api/v1/auctions?cursor=' + nextCursor)).statusCode,
    400,
  )
  assert.equal((await first.inject('/api/v1/me/listings')).statusCode, 404)
})
