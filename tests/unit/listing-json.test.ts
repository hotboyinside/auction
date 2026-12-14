import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { buildApp } from '../../services/auctions/src/app.js'

test('listing routes validate the original JSON representation of monetary amounts', async (context) => {
  const app = buildApp({
    databaseUrl: 'postgres://test@127.0.0.1:5432/auctions',
    emailChallenge: {
      origin: 'https://auction.example',
      secret: 'integration-test-secret-for-listing-json',
    },
  })

  context.after(() => app.close())

  const url = '/api/v1/me/listings'
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'idempotency-key': randomUUID(),
  }

  const id = randomUUID()
  const draft = JSON.stringify({
    title: 'Вещь',
    description: 'Описание',
    condition: 'Состояние',
    provenance: 'Происхождение',
    contents: 'Комплект',
    photoIds: [id],
    categoryId: id,
    startPriceMinor: 300000,
    bidStepMinor: 200,
    shippingCityId: id,
    destinations: [{ destinationCityId: id, priceMinor: 0, estimatedDays: 2 }],
  })

  for (const [source, replacement] of [
    ['"startPriceMinor":300000', '"startPriceMinor":300000.00000000001'],
    ['"bidStepMinor":200', '"bidStepMinor":200.00000000000001'],
    ['"priceMinor":0', '"priceMinor":1e-99999'],
    ['"startPriceMinor":300000', '"startPriceMinor":9007199254740991.1'],
  ] as const) {
    const response = await app.inject({
      method: 'POST',
      url,
      headers,
      payload: draft.replace(source, replacement),
    })

    assert.equal(response.statusCode, 400, replacement)
    assert.equal(response.json().code, 'INVALID_REQUEST')
    assert.match(response.json().title, /exact safe integers/)
  }

  const replace = await app.inject({
    method: 'PUT',
    url: url + '/' + id,
    headers,
    payload: draft.replace('"priceMinor":0', '"priceMinor":0.1'),
  })

  assert.equal(replace.statusCode, 400)
  assert.match(replace.json().title, /exact safe integers/)

  for (const payload of [
    draft,
    draft.replace('"startPriceMinor":300000', '"startPriceMinor":3000000e-1'),
    draft.replace('"priceMinor":0', '"priceMinor":0e-99999'),
  ]) {
    const response = await app.inject({ method: 'POST', url, headers, payload })

    assert.equal(response.statusCode, 401)
    assert.equal(response.json().code, 'SESSION_REQUIRED')
  }

  const malformed = await app.inject({
    method: 'POST',
    url,
    headers,
    payload: '{',
  })

  assert.equal(malformed.statusCode, 400)
  assert.equal(malformed.json().code, 'INVALID_REQUEST')

  const rejectedProperty = await app.inject({
    method: 'POST',
    url,
    headers,
    payload: '{"__proto__":{},' + draft.slice(1),
  })

  assert.equal(rejectedProperty.statusCode, 400)
  assert.equal(rejectedProperty.json().code, 'INVALID_REQUEST')

  const unsupportedSubmission = await app.inject({
    method: 'POST',
    url: url + '/' + id + '/submissions',
    headers: { ...headers, 'content-type': 'application/octet-stream' },
    payload: 'example',
  })

  assert.equal(unsupportedSubmission.statusCode, 415)
  assert.equal(unsupportedSubmission.json().code, 'INVALID_REQUEST')
})
