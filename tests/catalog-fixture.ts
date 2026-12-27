import assert from 'node:assert/strict'
import type { components } from '../packages/api-client/src/types.js'
import type { TestSession } from './auth-fixture.js'
import {
  get,
  listing,
  problem,
  submitForReview,
  write,
} from './listing-fixture.js'

type Schemas = components['schemas']
const auctions = '/api/v1/auctions'
const drafts = '/api/v1/editor/auctions'

export const details = {
  title: 'Радиотехника',
  description: 'Коллекция радиоприёмников',
  timeZone: 'Europe/Moscow',
  startsAt: '2080-02-01T10:00:00.000Z',
  rules: {
    initialDurationSeconds: 90,
    extensionWindowSeconds: 20,
    maximumDurationSeconds: 300,
  },
}

export async function read<T>(path: string, session?: TestSession): Promise<T> {
  const response = await get(path, session)
  assert.equal(response.status, 200, path)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)

  return response.json()
}

export async function approve(existing?: {
  seller: TestSession
  editor: TestSession
}) {
  const submitted = await submitForReview(undefined, existing)
  const { editor, seller, own, pending, decisions } = submitted
  const reviewed = await write(
    decisions,
    'POST',
    editor,
    { decision: 'approve' },
    pending.etag,
  )

  assert.equal(reviewed.status, 201)
  await reviewed.body?.cancel()
  const { body } = await listing(await get(own, seller))

  return { ...submitted, selected: { id: body.id, version: body.version } }
}

export async function publish(
  editor: TestSession,
  listings: Schemas['AuctionDraftListing'][],
  startsAt = details.startsAt,
) {
  const created = await write(drafts, 'POST', editor, {
    ...details,
    startsAt,
    listings,
  })

  assert.equal(created.status, 201)
  const { id } = await created.json()
  const etag = created.headers.get('etag')
  assert.ok(etag)
  const path = auctions + '/' + id
  await problem(await get(path), 404, 'NOT_FOUND')
  await problem(await get(path + '/lots', editor), 404, 'NOT_FOUND')

  const published = await write(
    drafts + '/' + id + '/publications',
    'POST',
    editor,
    { sellerTermsConfirmed: true },
    etag,
  )

  assert.equal(published.status, 201)
  const body: Schemas['Publication'] = await published.json()
  assert.equal(body.auctionId, id)

  return { path, ...body }
}
