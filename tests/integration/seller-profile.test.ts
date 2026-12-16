import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import type { components } from '../../packages/api-client/src/types.js'
import {
  loginAsEditor,
  createBuyerSession,
  updateIdentityFixture,
  type TestSession,
} from '../auth-fixture.js'
import { origin } from '../fixture.js'
import { reviewDuringAccountChange, writeHeaders } from '../seller-fixture.js'

const ownPath = '/api/v1/me/seller-profile'
const editorPath = '/api/v1/editor/seller-profiles'
const initial = {
  displayName: 'Продавец',
  phone: '+70000000000',
  shippingCityId: '60000000-0000-4000-8000-000000000001',
  acceptsDispatchTerms: true,
} as const

type Profile = components['schemas']['SaleProfile']
type Decision = components['schemas']['ReviewDecision']
type Page = components['schemas']['SaleProfilePage']

function get(path: string, session?: TestSession) {
  return fetch(origin + path, {
    headers: session ? { cookie: session.cookie } : {},
  })
}

function write(
  path: string,
  method: 'PUT' | 'POST',
  session: TestSession,
  body: unknown,
  key: string,
  etag?: string,
) {
  return fetch(origin + path, {
    method,
    headers: {
      origin,
      cookie: session.cookie,
      'content-type': 'application/json',
      'x-csrf-token': session.csrfToken,
      'idempotency-key': key,
      ...(etag ? { 'if-match': etag } : {}),
    },
    body: JSON.stringify(body),
  })
}

async function problem(response: Response, status: number, code: string) {
  assert.equal(response.status, status)
  assert.match(
    response.headers.get('content-type') ?? '',
    /^application\/problem\+json/,
  )
  const body = await response.json()
  assert.equal(body.code, code)

  return body.title
}

async function profile(response: Response, status: number) {
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  const body = (await response.json()) as Profile
  const etag = response.headers.get('etag')
  assert.equal(etag, '"v' + body.version + '"')

  return { body, etag: etag! }
}

async function roles(session: TestSession) {
  const response = await get('/api/v1/me/session', session)
  assert.equal(response.status, 200)

  return ((await response.json()) as { roles: string[] }).roles
}

test(
  'a waiting review fails when the editor invitation has been revoked',
  { timeout: 20_000 },
  async () => {
    const editorEmail = randomUUID() + '@example.test'
    updateIdentityFixture(
      editorEmail,
      "INSERT INTO auctions.editor_invitations (id, email) VALUES (gen_random_uuid(), :'email');",
    )
    const editor = loginAsEditor(editorEmail)
    const owner = createBuyerSession()
    const created = await profile(
      await write(ownPath, 'PUT', owner, initial, randomUUID()),
      201,
    )

    const review = await reviewDuringAccountChange(
      owner.userId,
      () =>
        write(
          editorPath + '/' + created.body.id + '/decisions',
          'POST',
          editor,
          { decision: 'approve' },
          randomUUID(),
          created.etag,
        ),
      () =>
        updateIdentityFixture(
          editorEmail,
          "UPDATE auctions.editor_invitations SET revoked_at = clock_timestamp() WHERE email = :'email';",
        ),
    )

    await problem(review, 403, 'FORBIDDEN')
    assert.deepEqual(
      (await profile(await get(ownPath, owner), 200)).body,
      created.body,
    )
    assert.deepEqual(await roles(owner), ['buyer'])
  },
)

test(
  'seller registration, versioned review, retries and role changes through Nginx',
  { timeout: 45_000 },
  async () => {
    const editorEmail = randomUUID() + '@example.test'
    updateIdentityFixture(
      editorEmail,
      "INSERT INTO auctions.editor_invitations (id, email) VALUES (gen_random_uuid(), :'email');",
    )
    const editor = loginAsEditor(editorEmail)
    const owner = createBuyerSession()
    const other = createBuyerSession()
    await problem(await get(ownPath), 401, 'SESSION_REQUIRED')
    await problem(await get(ownPath, owner), 404, 'NOT_FOUND')
    await problem(await get(editorPath, owner), 403, 'FORBIDDEN')

    for (const header of ['origin', 'x-csrf-token']) {
      const headers = new Headers(writeHeaders(owner, randomUUID()))
      headers.set('content-type', 'application/json')
      headers.delete(header)
      const response = await fetch(origin + ownPath, {
        method: 'PUT',
        headers,
        body: JSON.stringify(initial),
      })

      await problem(response, 403, 'FORBIDDEN')
    }

    await problem(
      await write(
        ownPath,
        'PUT',
        { ...owner, csrfToken: 'invalid' },
        initial,
        randomUUID(),
      ),
      403,
      'FORBIDDEN',
    )
    await problem(
      await write(
        ownPath,
        'PUT',
        owner,
        { ...initial, shippingCityId: randomUUID() },
        randomUUID(),
      ),
      422,
      'VALIDATION_FAILED',
    )
    await problem(
      await write(ownPath, 'PUT', owner, initial, randomUUID(), '"v1"'),
      412,
      'RESOURCE_VERSION_CONFLICT',
    )

    const firstKeys = [randomUUID(), randomUUID()]
    const padded = {
      ...initial,
      displayName: '  ' + initial.displayName + '  ',
      phone: ' ' + initial.phone,
    }

    const first = await Promise.all(
      firstKeys.map((key) => write(ownPath, 'PUT', owner, padded, key)),
    )

    assert.deepEqual(first.map((entry) => entry.status).sort(), [201, 428])
    const firstIndex = first.findIndex((entry) => entry.status === 201)
    const firstKey = firstKeys[firstIndex]!
    const created = await profile(first[firstIndex]!, 201)
    await problem(first[1 - firstIndex]!, 428, 'PRECONDITION_REQUIRED')
    assert.equal(created.body.status, 'pending_review')
    assert.equal(created.body.version, 1)
    assert.equal(created.body.displayName, initial.displayName)
    assert.equal(created.body.phone, initial.phone)
    assert.deepEqual(
      (
        await profile(
          await write(ownPath, 'PUT', owner, initial, firstKey),
          200,
        )
      ).body,
      created.body,
    )
    await problem(await get(ownPath, other), 404, 'NOT_FOUND')
    await problem(
      await write(
        ownPath,
        'PUT',
        owner,
        { ...initial, displayName: 'Другое имя' },
        firstKey,
      ),
      409,
      'IDEMPOTENCY_KEY_REUSED',
    )
    await problem(
      await write(ownPath, 'PUT', owner, initial, randomUUID()),
      428,
      'PRECONDITION_REQUIRED',
    )

    await profile(
      await write(ownPath, 'PUT', other, initial, randomUUID()),
      201,
    )
    const listPath = editorPath + '?status=pending_review&limit=1'
    const firstPage = await get(listPath, editor)
    assert.equal(firstPage.status, 200)
    const page = (await firstPage.json()) as Page
    const cursor = page.pagination.nextCursor
    assert.ok(cursor)
    assert.equal(page.data.length, 1)
    assert.ok(!Object.hasOwn(page.data[0]!, 'createdAt'))
    const next = await get(listPath + '&cursor=' + cursor, editor)
    assert.equal(next.status, 200)
    assert.notEqual(((await next.json()) as Page).data[0]?.id, page.data[0]?.id)
    await problem(
      await get(editorPath + '?status=approved&cursor=' + cursor, editor),
      400,
      'INVALID_REQUEST',
    )

    const editPath = editorPath + '/' + created.body.id
    const reviewPath = editPath + '/decisions'
    const review = { decision: 'request_changes', reason: 'Уточните телефон' }
    assert.deepEqual(
      (await profile(await get(editPath, editor), 200)).body,
      created.body,
    )
    await problem(await get(editPath, other), 403, 'FORBIDDEN')
    const denied = await write(
      reviewPath,
      'POST',
      { ...owner, csrfToken: 'invalid' },
      review,
      randomUUID(),
      created.etag,
    )

    assert.equal(await problem(denied, 403, 'FORBIDDEN'), 'Access denied')
    await problem(
      await write(reviewPath, 'POST', editor, review, randomUUID()),
      428,
      'PRECONDITION_REQUIRED',
    )
    await problem(
      await write(
        reviewPath,
        'POST',
        editor,
        { decision: 'reject', reason: '  ' },
        randomUUID(),
        created.etag,
      ),
      422,
      'VALIDATION_FAILED',
    )
    const reviewKeys = [randomUUID(), randomUUID()]
    const reviews = await Promise.all(
      reviewKeys.map((key) =>
        write(
          reviewPath,
          'POST',
          editor,
          { ...review, reason: ' ' + review.reason + ' ' },
          key,
          created.etag,
        ),
      ),
    )

    assert.deepEqual(reviews.map((entry) => entry.status).sort(), [201, 412])
    const reviewIndex = reviews.findIndex((entry) => entry.status === 201)
    const saved = (await reviews[reviewIndex]!.json()) as Decision
    await problem(reviews[1 - reviewIndex]!, 412, 'RESOURCE_VERSION_CONFLICT')
    const replay = await write(
      reviewPath,
      'POST',
      editor,
      review,
      reviewKeys[reviewIndex]!,
      created.etag,
    )

    assert.equal(replay.status, 200)
    assert.deepEqual(await replay.json(), saved)
    await problem(
      await write(
        reviewPath,
        'POST',
        editor,
        { decision: 'approve' },
        reviewKeys[reviewIndex]!,
        created.etag,
      ),
      409,
      'IDEMPOTENCY_KEY_REUSED',
    )

    const requested = await profile(await get(ownPath, owner), 200)
    assert.equal(requested.body.reviewComment, review.reason)
    assert.equal(requested.body.status, 'changes_requested')
    assert.deepEqual(await roles(owner), ['buyer'])
    await problem(
      await write(ownPath, 'PUT', owner, initial, randomUUID(), created.etag),
      412,
      'RESOURCE_VERSION_CONFLICT',
    )
    await problem(
      await write(
        reviewPath,
        'POST',
        editor,
        { decision: 'approve' },
        randomUUID(),
        requested.etag,
      ),
      409,
      'STATE_CONFLICT',
    )
    const corrected = { ...initial, phone: '+70000000001' }
    const rejectedInput = await profile(
      await write(
        ownPath,
        'PUT',
        owner,
        corrected,
        randomUUID(),
        requested.etag,
      ),
      200,
    )

    assert.equal(rejectedInput.body.status, 'pending_review')
    const rejection = await write(
      reviewPath,
      'POST',
      editor,
      { decision: 'reject', reason: 'Подтверждение не получено' },
      randomUUID(),
      rejectedInput.etag,
    )

    assert.equal(rejection.status, 201)
    const rejected = await profile(await get(ownPath, owner), 200)
    assert.equal(rejected.body.status, 'rejected')
    assert.equal(rejected.body.reviewComment, 'Подтверждение не получено')
    const approvedInput = await profile(
      await write(ownPath, 'PUT', owner, initial, randomUUID(), rejected.etag),
      200,
    )

    assert.equal(approvedInput.body.reviewComment, null)
    const approval = await write(
      reviewPath,
      'POST',
      editor,
      { decision: 'approve' },
      randomUUID(),
      approvedInput.etag,
    )

    assert.equal(approval.status, 201)
    assert.deepEqual(await roles(owner), ['buyer', 'seller'])

    const approved = await profile(await get(ownPath, owner), 200)
    assert.equal(approved.body.status, 'approved')
    assert.deepEqual(
      (
        await profile(
          await write(
            ownPath,
            'PUT',
            owner,
            initial,
            randomUUID(),
            approved.etag,
          ),
          200,
        )
      ).body,
      approved.body,
    )
    const changed = await profile(
      await write(
        ownPath,
        'PUT',
        owner,
        corrected,
        randomUUID(),
        approved.etag,
      ),
      200,
    )

    assert.equal(changed.body.status, 'pending_review')
    assert.deepEqual(await roles(owner), ['buyer'])
    assert.deepEqual(
      (
        await profile(
          await write(ownPath, 'PUT', owner, initial, firstKey),
          200,
        )
      ).body,
      changed.body,
    )
  },
)
