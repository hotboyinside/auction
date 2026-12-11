import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  loginAsEditor,
  loginWithCode,
  updateIdentityFixture,
  type TestSession,
} from '../auth-fixture.js'
import { origin } from '../fixture.js'

import {
  internalOrigin,
  isStorageEnabled,
  publicOrigin,
  storageCli,
} from '../storage-fixture.js'

const path = origin + '/api/v1/uploads'
const cityId = '60000000-0000-4000-8000-000000000001'

function writeHeaders(
  session: TestSession,
  key: string,
  extra?: Record<string, string>,
) {
  return {
    origin,
    cookie: session.cookie,
    'x-csrf-token': session.csrfToken,
    'idempotency-key': key,
    ...extra,
  }
}

function upload(
  session: TestSession,
  image: Blob,
  key = randomUUID(),
  purpose = 'listing_photo',
  extra?: Record<string, string>,
) {
  const data = new FormData()
  // The parser must support the file preceding the purpose field.
  data.append('file', image, 'upload.png')
  data.append('purpose', purpose)

  return fetch(path, {
    method: 'POST',
    headers: writeHeaders(session, key, extra),
    body: data,
  })
}

async function problem(response: Response, status: number, code: string) {
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  const body = await response.json()
  assert.equal(body.code, code)
}

async function approveSeller(seller: TestSession) {
  const email = randomUUID() + '@example.test'
  updateIdentityFixture(
    email,
    "INSERT INTO auctions.editor_invitations (id, email) VALUES (gen_random_uuid(), :'email');",
  )
  const editor = loginAsEditor(email)
  const profile = await fetch(origin + '/api/v1/me/seller-profile', {
    method: 'PUT',
    headers: writeHeaders(seller, randomUUID(), {
      'content-type': 'application/json',
    }),
    body: JSON.stringify({
      displayName: 'Продавец',
      phone: '+70000000000',
      shippingCityId: cityId,
      acceptsDispatchTerms: true,
    }),
  })

  assert.equal(profile.status, 201)
  const { id } = await profile.json()
  const etag = profile.headers.get('etag')
  assert.ok(etag)
  const review = await fetch(
    origin + '/api/v1/editor/seller-profiles/' + id + '/decisions',
    {
      method: 'POST',
      headers: writeHeaders(editor, randomUUID(), {
        'content-type': 'application/json',
        'if-match': etag,
      }),
      body: JSON.stringify({ decision: 'approve' }),
    },
  )

  assert.equal(review.status, 201)
  await review.body?.cancel()
}

test(
  'approved seller uploads a private photo and repeats reuse the same upload',
  {
    skip: !isStorageEnabled,
    timeout: 45_000,
  },
  async () => {
    const seller = await loginWithCode(randomUUID() + '@example.test')
    const other = await loginWithCode(randomUUID() + '@example.test')
    const bytes = await readFile(
      new URL('../../infra/storage/sample.png', import.meta.url),
    )

    const image = new Blob([new Uint8Array(bytes)], {
      type: 'application/octet-stream',
    })

    await problem(await upload(seller, image), 403, 'FORBIDDEN')
    await approveSeller(seller)
    await problem(
      await upload(seller, image, randomUUID(), 'listing_photo', {
        'x-csrf-token': 'invalid',
      }),
      403,
      'FORBIDDEN',
    )
    await problem(
      await upload(seller, image, randomUUID(), 'claim_evidence'),
      503,
      'SERVICE_UNAVAILABLE',
    )

    const key = randomUUID()
    const boundary = 'upload-test-boundary'
    const incompleteForm = Buffer.concat([
      Buffer.from(
        [
          '--' + boundary,
          'Content-Disposition: form-data; name="purpose"',
          '',
          'listing_photo',
          '--' + boundary,
          'Content-Disposition: form-data; name="file"; filename="sample.png"',
          'Content-Type: image/png',
          '',
          '',
        ].join('\r\n'),
      ),
      bytes,
    ])

    await problem(
      await fetch(path, {
        method: 'POST',
        headers: writeHeaders(seller, key, {
          'content-type': 'multipart/form-data; boundary=' + boundary,
        }),
        body: new Uint8Array(incompleteForm),
        signal: AbortSignal.timeout(5_000),
      }),
      400,
      'INVALID_REQUEST',
    )

    const [first, second] = await Promise.all([
      upload(seller, image, key),
      upload(seller, image, key),
    ])

    const responses = [first, second]
    assert.deepEqual(
      responses.map((response) => response.status).sort(),
      [200, 201],
    )
    const results = await Promise.all(
      responses.map(async (response) => {
        assert.match(response.headers.get('cache-control') ?? '', /no-store/)

        return response.json()
      }),
    )

    const [saved, repeated] = results
    assert.deepEqual(saved, repeated)
    assert.equal(saved.status, 'ready')
    const ownStatus = await fetch(path + '/' + saved.id, {
      headers: { cookie: seller.cookie },
    })

    assert.equal(ownStatus.status, 200)
    assert.deepEqual(await ownStatus.json(), saved)
    await problem(
      await fetch(path + '/' + saved.id, { headers: { cookie: other.cookie } }),
      404,
      'NOT_FOUND',
    )
    await problem(await fetch(path + '/' + saved.id), 401, 'SESSION_REQUIRED')

    const keyInStorage = 'listing-photos/' + saved.id
    const stored = JSON.parse(
      storageCli(
        internalOrigin,
        's3api',
        'head-object',
        '--bucket',
        'auction-private',
        '--key',
        keyInStorage,
      ),
    ) as { ContentType: string; ContentLength: number }

    assert.equal(stored.ContentType, 'image/png')
    assert.equal(stored.ContentLength, bytes.length)
    const privateObject = await fetch(
      publicOrigin + '/auction-private/' + keyInStorage,
    )

    assert.equal(privateObject.status, 403)
    await privateObject.body?.cancel()

    await problem(
      await upload(seller, new Blob(['not a picture'], { type: 'image/png' })),
      422,
      'UPLOAD_UNSUPPORTED_TYPE',
    )
    await problem(
      await upload(seller, new Blob([new Uint8Array(bytes.subarray(0, 40))])),
      422,
      'UPLOAD_INVALID_IMAGE',
    )
    await problem(
      await upload(seller, new Blob([new Uint8Array(5 * 1024 * 1024 + 1)])),
      422,
      'UPLOAD_TOO_LARGE',
    )
    await problem(
      await upload(seller, new Blob([new Uint8Array(6 * 1024 * 1024 + 1)])),
      422,
      'UPLOAD_TOO_LARGE',
    )

    // After normalizing media type, the bytes still determine command identity.
    const withTrailingByte = new Blob(
      [new Uint8Array(bytes), new Uint8Array([0])],
      { type: 'image/png' },
    )

    await problem(
      await upload(seller, withTrailingByte, key),
      409,
      'IDEMPOTENCY_KEY_REUSED',
    )
  },
)
