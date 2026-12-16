import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { buildApp } from '../../services/auctions/src/app.js'

test('editor auction routes reject malformed commands before authentication and protect drafts', async (context) => {
  const app = buildApp({
    databaseUrl: 'postgres://test@127.0.0.1:5432/auctions',
    emailChallenge: {
      origin: 'https://auction.example',
      secret: 'auction-publication-validation',
    },
  })

  context.after(() => app.close())

  const url = '/api/v1/editor/auctions'
  const id = randomUUID()
  const headers = { 'idempotency-key': randomUUID() }
  const data = {
    title: 'Тема',
    description: 'Описание',
    startsAt: '2028-01-01T10:00:00Z',
    timeZone: 'Europe/Moscow',
    rules: {
      initialDurationSeconds: 90,
      extensionWindowSeconds: 20,
      maximumDurationSeconds: 300,
    },
    listings: [],
  }

  for (const path of [url, url + '/' + id]) {
    const response = await app.inject({ method: 'GET', url: path })
    assert.equal(response.statusCode, 401)
    assert.match(response.headers['cache-control'] ?? '', /no-store/)
  }

  for (const query of ['?limit=101', '?status=open', '?sellerId=' + id]) {
    assert.equal(
      (await app.inject({ method: 'GET', url: url + query })).statusCode,
      400,
    )
  }

  for (const input of [
    { ...data, startsAt: '2028-01-01' },
    { ...data, rules: { ...data.rules, extensionWindowSeconds: 0 } },
    { ...data, rules: { ...data.rules, maximumDurationSeconds: 3601 } },
    { ...data, listingIds: [id] },
    { ...data, listings: [id] },
    { ...data, listings: [{ id }] },
    { ...data, listings: [{ id, version: 0 }] },
    { ...data, listings: [{ id, version: '3' }] },
    {
      ...data,
      listings: [
        { id, version: 1 },
        { id, version: 1 },
      ],
    },
    {
      ...data,
      listings: Array.from({ length: 101 }, () => ({
        id: randomUUID(),
        version: 1,
      })),
    },
    { ...data, extra: true },
  ]) {
    const res = await app.inject({
      method: 'POST',
      url,
      headers,
      payload: input,
    })

    assert.equal(res.statusCode, 400)
    assert.equal(res.json().code, 'INVALID_REQUEST')
  }

  assert.equal(
    (await app.inject({ method: 'POST', url, headers, payload: data }))
      .statusCode,
    401,
  )
  const publishUrl = url + '/' + id + '/publications'

  for (const payload of [
    {},
    { sellerTermsConfirmed: false },
    { sellerTermsConfirmed: 'true' },
  ]) {
    assert.equal(
      (await app.inject({ method: 'POST', url: publishUrl, headers, payload }))
        .statusCode,
      400,
    )
  }

  const withdrawUrl = '/api/v1/editor/lots/' + id + '/withdrawals'

  for (const payload of [
    { expectedLotVersion: 1, reason: '' },
    { expectedLotVersion: 0, reason: 'Unavailable' },
  ]) {
    assert.equal(
      (await app.inject({ method: 'POST', url: withdrawUrl, headers, payload }))
        .statusCode,
      400,
    )
  }
})
