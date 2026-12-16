import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

import type { components } from '../packages/api-client/src/types.js'
import { createBuyerSession, type TestSession } from './auth-fixture.js'
import { origin } from './fixture.js'
import { approveSeller, sellerCityId, writeHeaders } from './seller-fixture.js'

type Listing = components['schemas']['Listing']
type ListingInput = components['schemas']['ListingInput']

type CategoryPage = components['schemas']['CategoryPage']

const ownerPath = '/api/v1/me/listings'
const editorPath = '/api/v1/editor/listings'
const categoriesPath = '/api/v1/categories'

export function get(path: string, session?: TestSession) {
  return fetch(origin + path, {
    headers: session ? { cookie: session.cookie } : {},
  })
}

export function write(
  path: string,
  method: 'PUT' | 'POST',
  session: TestSession,
  body?: unknown,
  etag?: string,
  key = randomUUID(),
) {
  const headers = writeHeaders(session, key)

  if (etag !== undefined) {
    Object.assign(headers, { 'if-match': etag })
  }

  if (body !== undefined) {
    Object.assign(headers, { 'content-type': 'application/json' })
  }

  return fetch(origin + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

export async function problem(
  response: Response,
  status: number,
  code: string,
) {
  assert.equal(response.status, status)

  const body = (await response.json()) as { code: string }
  assert.equal(body.code, code)
}

export async function listing(response: Response, status = 200) {
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  const body = (await response.json()) as Listing
  const etag = response.headers.get('etag')
  assert.equal(etag, '"v' + body.version + '"')

  return { body, etag: etag! }
}

export function listingInput(
  photoId: string,
  categoryId: string,
): ListingInput {
  return {
    title: 'Винтажное радио',
    description: 'Настольный радиоприёмник',
    condition: 'Царапины на ручке',
    provenance: 'Семейная коллекция',
    contents: 'Радио и инструкция',
    photoIds: [photoId],
    categoryId,
    startPriceMinor: 300_000,
    bidStepMinor: 10_000,
    shippingCityId: sellerCityId,
    destinations: [
      {
        destinationCityId: sellerCityId,
        priceMinor: 40_000,
        estimatedDays: 2,
      },
    ],
  }
}

export async function upload(session: TestSession) {
  const bytes = new Uint8Array(
    await readFile(new URL('../infra/storage/sample.png', import.meta.url)),
  )

  const form = new FormData()
  form.append('file', new Blob([bytes], { type: 'image/png' }), 'sample.png')
  form.append('purpose', 'listing_photo')
  const response = await fetch(origin + '/api/v1/uploads', {
    method: 'POST',
    headers: writeHeaders(session, randomUUID()),
    body: form,
  })

  assert.equal(response.status, 201)
  const { id } = (await response.json()) as { id: string }

  return { id, bytes }
}

export async function submitForReview(
  destinations?: ListingInput['destinations'],
  existing?: { seller: TestSession; editor: TestSession },
) {
  const seller = existing?.seller ?? createBuyerSession()
  const editor = existing?.editor ?? (await approveSeller(seller))
  const category = ((await (await get(categoriesPath)).json()) as CategoryPage)
    .data[0]

  assert.ok(category)
  const photo = await upload(seller)
  const details = listingInput(photo.id, category.id)

  if (destinations) {
    details.destinations = destinations
  }

  const useDefault = { ...details, shippingCityId: undefined }
  const createKey = randomUUID()
  const draft = await listing(
    await write(ownerPath, 'POST', seller, useDefault, undefined, createKey),
    201,
  )

  assert.deepEqual(draft.body.details, details)
  const own = ownerPath + '/' + draft.body.id
  const decisions = editorPath + '/' + draft.body.id + '/decisions'
  const submission = await write(
    own + '/submissions',
    'POST',
    seller,
    undefined,
    draft.etag,
  )

  assert.equal(submission.status, 201)
  await submission.body?.cancel()
  const pending = await listing(await get(own, seller))

  return {
    seller,
    editor,
    own,
    decisions,
    pending,
    details,
    useDefault,
    createKey,
  }
}
