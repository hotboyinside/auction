import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import type { components } from '../../packages/api-client/src/types.js'
import {
  expireFixture,
  createBuyerSession,
  type TestSession,
} from '../auth-fixture.js'
import { origin, runFixtureSql } from '../fixture.js'
import {
  approveSeller,
  reviewDuringAccountChange,
  sellerCityId,
  writeHeaders,
} from '../seller-fixture.js'
import { isStorageEnabled } from '../storage-fixture.js'

type Listing = components['schemas']['Listing']
type ListingInput = components['schemas']['ListingInput']
type ListingPage = components['schemas']['ListingPage']
type CategoryPage = components['schemas']['CategoryPage']
type Submission = components['schemas']['Submission']

const ownerPath = '/api/v1/me/listings'
const editorPath = '/api/v1/editor/listings'
const categoriesPath = '/api/v1/categories'

function get(path: string, session?: TestSession) {
  return fetch(origin + path, {
    headers: session ? { cookie: session.cookie } : {},
  })
}

function write(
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

async function problem(response: Response, status: number, code: string) {
  assert.equal(response.status, status)

  const body = (await response.json()) as { code: string }
  assert.equal(body.code, code)
}

async function listing(response: Response, status = 200) {
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  const body = (await response.json()) as Listing
  const etag = response.headers.get('etag')
  assert.equal(etag, '"v' + body.version + '"')

  return { body, etag: etag! }
}

function listingInput(photoId: string, categoryId: string): ListingInput {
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

async function upload(session: TestSession) {
  const bytes = new Uint8Array(
    await readFile(new URL('../../infra/storage/sample.png', import.meta.url)),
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

test(
  'seller submits a private listing and the editor requests changes and approves one reviewed version',
  {
    skip: !isStorageEnabled,
    timeout: 40_000,
  },
  async () => {
    const seller = createBuyerSession()
    const other = createBuyerSession()
    const editor = await approveSeller(seller)
    const { id: photoId, bytes } = await upload(seller)

    const categoryResponse = await get(categoriesPath + '?limit=1')
    assert.equal(categoryResponse.status, 200)
    const categories = (await categoryResponse.json()) as CategoryPage
    const category = categories.data[0]
    assert.ok(category && categories.pagination.nextCursor)
    const next = await get(
      categoriesPath + '?limit=1&cursor=' + categories.pagination.nextCursor,
    )

    assert.equal(next.status, 200)
    const secondCategory = ((await next.json()) as CategoryPage).data[0]
    assert.ok(secondCategory)
    assert.notEqual(category.id, secondCategory.id)

    const details = listingInput(photoId, category.id)

    await problem(
      await write(ownerPath, 'POST', other, details),
      403,
      'FORBIDDEN',
    )
    await approveSeller(other)
    const { id: otherPhoto } = await upload(other)
    await problem(
      await write(ownerPath, 'POST', seller, {
        ...details,
        photoIds: [otherPhoto],
      }),
      422,
      'VALIDATION_FAILED',
    )
    await problem(
      await write(ownerPath, 'POST', seller, {
        ...details,
        photoIds: [randomUUID()],
      }),
      422,
      'VALIDATION_FAILED',
    )
    await problem(
      await write(ownerPath, 'POST', seller, {
        ...details,
        categoryId: randomUUID(),
      }),
      422,
      'VALIDATION_FAILED',
    )
    await problem(
      await write(ownerPath, 'POST', seller, {
        ...details,
        shippingCityId: randomUUID(),
      }),
      422,
      'VALIDATION_FAILED',
    )
    await problem(
      await write(ownerPath, 'POST', seller, { ...details, title: '   ' }),
      422,
      'VALIDATION_FAILED',
    )
    await problem(
      await write(ownerPath, 'POST', seller, {
        ...details,
        photoIds: [photoId, photoId.toUpperCase()],
      }),
      422,
      'VALIDATION_FAILED',
    )

    const boundaryAmounts: ListingInput = {
      ...details,
      startPriceMinor: Number.MAX_SAFE_INTEGER - 2,
      bidStepMinor: 2,
      destinations: [
        { destinationCityId: sellerCityId, priceMinor: 2, estimatedDays: 2 },
      ],
    }

    await problem(
      await write(ownerPath, 'POST', seller, {
        ...boundaryAmounts,
        bidStepMinor: 3,
      }),
      422,
      'VALIDATION_FAILED',
    )

    const boundaryDraft = await listing(
      await write(ownerPath, 'POST', seller, boundaryAmounts),
      201,
    )

    assert.deepEqual(boundaryDraft.body.details, boundaryAmounts)
    await problem(
      await write(
        ownerPath + '/' + boundaryDraft.body.id,
        'PUT',
        seller,
        {
          ...boundaryAmounts,
          destinations: [
            {
              destinationCityId: sellerCityId,
              priceMinor: 3,
              estimatedDays: 2,
            },
          ],
        },
        boundaryDraft.etag,
      ),
      422,
      'VALIDATION_FAILED',
    )

    const boundarySubmission = await write(
      ownerPath + '/' + boundaryDraft.body.id + '/submissions',
      'POST',
      seller,
      undefined,
      boundaryDraft.etag,
    )

    assert.equal(boundarySubmission.status, 201)
    await boundarySubmission.body?.cancel()

    const boundaryReviewPath = editorPath + '/' + boundaryDraft.body.id
    const boundaryForReview = await listing(
      await get(boundaryReviewPath, editor),
    )

    const boundaryApproval = await write(
      boundaryReviewPath + '/decisions',
      'POST',
      editor,
      { decision: 'approve' },
      boundaryForReview.etag,
    )

    assert.equal(boundaryApproval.status, 201)
    await boundaryApproval.body?.cancel()

    const createKey = randomUUID()
    const draft = await listing(
      await write(ownerPath, 'POST', seller, details, undefined, createKey),
      201,
    )

    const repeat = await listing(
      await write(ownerPath, 'POST', seller, details, undefined, createKey),
    )

    assert.deepEqual(repeat, draft)
    assert.equal(draft.body.status, 'draft')
    assert.deepEqual(draft.body.details, details)
    await problem(
      await write(
        ownerPath,
        'POST',
        seller,
        { ...details, title: 'Другая вещь' },
        undefined,
        createKey,
      ),
      409,
      'IDEMPOTENCY_KEY_REUSED',
    )
    const own = ownerPath + '/' + draft.body.id
    const edit = editorPath + '/' + draft.body.id
    const submissions = own + '/submissions'
    const decisions = edit + '/decisions'

    await problem(await get(own, other), 404, 'NOT_FOUND')
    await problem(await get(edit, seller), 403, 'FORBIDDEN')
    await problem(
      await get(own + '/photos/' + photoId),
      401,
      'SESSION_REQUIRED',
    )
    await problem(
      await get(own + '/photos/' + photoId, other),
      404,
      'NOT_FOUND',
    )
    await problem(
      await get(edit + '/photos/' + randomUUID(), editor),
      404,
      'NOT_FOUND',
    )
    const photo = await get(edit + '/photos/' + photoId, editor)
    assert.equal(photo.status, 200)
    assert.equal(photo.headers.get('content-type'), 'image/png')
    assert.match(photo.headers.get('cache-control') ?? '', /no-store/)
    assert.deepEqual(new Uint8Array(await photo.arrayBuffer()), bytes)

    // Existing photo bindings survive expiry; a new binding with that ID does not.
    expireFixture('uploads', photoId)
    const attachedUpload = await get('/api/v1/uploads/' + photoId, seller)
    assert.equal(attachedUpload.status, 200)
    assert.equal((await attachedUpload.json()).status, 'ready')
    await problem(
      await write(ownerPath, 'POST', seller, details),
      422,
      'VALIDATION_FAILED',
    )
    await problem(
      await write(own, 'PUT', seller, details),
      428,
      'PRECONDITION_REQUIRED',
    )
    const submittedKey = randomUUID()
    const submitted = await write(
      submissions,
      'POST',
      seller,
      undefined,
      draft.etag,
      submittedKey,
    )

    assert.equal(submitted.status, 201)
    const submission = (await submitted.json()) as Submission
    assert.equal(submission.listingId, draft.body.id)
    await problem(
      await write(submissions, 'POST', seller, undefined, draft.etag),
      412,
      'RESOURCE_VERSION_CONFLICT',
    )
    const pending = await listing(await get(edit, editor))
    assert.equal(pending.body.status, 'submitted')
    await problem(
      await write(own, 'PUT', seller, details, pending.etag),
      409,
      'STATE_CONFLICT',
    )
    await problem(
      await write(
        decisions,
        'POST',
        editor,
        { decision: 'request_changes' },
        pending.etag,
      ),
      422,
      'VALIDATION_FAILED',
    )
    const feedback = await write(
      decisions,
      'POST',
      editor,
      { decision: 'request_changes', reason: 'Уточните состояние' },
      pending.etag,
    )

    assert.equal(feedback.status, 201)
    await feedback.body?.cancel()

    const changes = await listing(await get(own, seller))
    assert.equal(changes.body.status, 'changes_requested')
    assert.equal(changes.body.reviewComment, 'Уточните состояние')
    const corrected = await listing(
      await write(
        own,
        'PUT',
        seller,
        { ...details, condition: 'Есть царапины, радио работает' },
        changes.etag,
      ),
    )

    const resubmitted = await write(
      submissions,
      'POST',
      seller,
      undefined,
      corrected.etag,
    )

    assert.equal(resubmitted.status, 201)
    assert.notEqual(
      ((await resubmitted.json()) as Submission).id,
      submission.id,
    )
    const replay = await write(
      submissions,
      'POST',
      seller,
      undefined,
      draft.etag,
      submittedKey,
    )

    assert.equal(replay.status, 200)
    assert.deepEqual(await replay.json(), submission)

    const readyForReview = await listing(await get(edit, editor))
    const approval = { decision: 'approve', categoryId: secondCategory.id }
    const decisionKeys = [randomUUID(), randomUUID()] as const
    const results = await Promise.all(
      decisionKeys.map((key) =>
        write(decisions, 'POST', editor, approval, readyForReview.etag, key),
      ),
    )

    const winnerIndex = results[0]?.status === 201 ? 0 : 1
    const winner = results[winnerIndex]
    const loser = results[1 - winnerIndex]

    assert.ok(winner && loser)
    assert.equal(winner.status, 201)
    await problem(loser, 412, 'RESOURCE_VERSION_CONFLICT')

    const outcome =
      (await winner.json()) as components['schemas']['ReviewDecision']

    const repeatedDecision = await write(
      decisions,
      'POST',
      editor,
      approval,
      readyForReview.etag,
      decisionKeys[winnerIndex],
    )

    assert.equal(repeatedDecision.status, 200)
    assert.deepEqual(await repeatedDecision.json(), outcome)

    const approved = await listing(await get(own, seller))
    assert.equal(approved.body.status, 'approved')
    assert.equal(approved.body.details.categoryId, secondCategory.id)

    const query =
      editorPath +
      '?status=' +
      approved.body.status +
      '&categoryId=' +
      approved.body.details.categoryId

    const queue = await get(query, editor)
    assert.equal(queue.status, 200)
    assert.ok(
      ((await queue.json()) as ListingPage).data.some(
        ({ id }) => id === draft.body.id,
      ),
    )
    const ownPage = await get(ownerPath, seller)
    assert.equal(ownPage.status, 200)
    assert.deepEqual(
      ((await ownPage.json()) as ListingPage).data.map(({ id }) => id).sort(),
      [boundaryDraft.body.id, draft.body.id].sort(),
    )
  },
)

test(
  'approval waits for the seller account and respects revocation during review',
  { skip: !isStorageEnabled, timeout: 40_000 },
  async () => {
    const { seller, editor, own, decisions, pending } = await submitForReview()
    const approve = () =>
      write(decisions, 'POST', editor, { decision: 'approve' }, pending.etag)

    const delayed = await reviewDuringAccountChange(
      seller.userId,
      approve,
      (execute) =>
        execute(
          "UPDATE auctions.accounts SET seller_approved_at = NULL WHERE id = :'owner';",
        ),
    )

    await problem(delayed, 409, 'STATE_CONFLICT')
    assert.deepEqual(await listing(await get(own, seller)), pending)
  },
)

const otherCity = '60000000-0000-4000-8000-000000000002'

async function submitForReview(destinations?: ListingInput['destinations']) {
  const seller = createBuyerSession()
  const editor = await approveSeller(seller)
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

test(
  'reordering destinations alone preserves approval and changes to a single price require review',
  { skip: !isStorageEnabled, timeout: 40_000 },
  async () => {
    const { seller, editor, own, decisions, pending, details } =
      await submitForReview([
        { destinationCityId: sellerCityId, priceMinor: 0, estimatedDays: 2 },
        { destinationCityId: otherCity, priceMinor: 9000, estimatedDays: 4 },
      ])

    const reordered = {
      ...details,
      destinations: [...details.destinations].reverse(),
    }

    await problem(
      await write(own, 'PUT', seller, reordered, pending.etag),
      409,
      'STATE_CONFLICT',
    )
    const approval = await write(
      decisions,
      'POST',
      editor,
      { decision: 'approve' },
      pending.etag,
    )

    assert.equal(approval.status, 201)
    await approval.body?.cancel()
    const approved = await listing(await get(own, seller))
    assert.equal(approved.body.status, 'approved')
    await problem(
      await write(own, 'PUT', seller, reordered, approved.etag),
      409,
      'STATE_CONFLICT',
    )
    assert.deepEqual(await listing(await get(own, seller)), approved)
    const changed = {
      ...details,
      destinations: reordered.destinations.map((route) =>
        route.destinationCityId === otherCity
          ? { ...route, priceMinor: 9500 }
          : route,
      ),
    }

    const updated = await listing(
      await write(own, 'PUT', seller, changed, approved.etag),
    )

    assert.equal(updated.body.status, 'submitted')
    assert.equal(updated.body.version, approved.body.version + 1)
    assert.deepEqual(updated.body.details, changed)
  },
)

test(
  'a removed destination blocks approval but the editor can request corrections',
  { skip: !isStorageEnabled, timeout: 40_000 },
  async () => {
    const id = randomUUID()
    const destination = {
      destinationCityId: id,
      priceMinor: 500,
      estimatedDays: 3,
    }

    runFixtureSql(
      "INSERT INTO auctions.shipping_cities (id, name) VALUES (:'id', 'Тестовый город');",
      'id',
      id,
    )
    const removeCity = () =>
      runFixtureSql(
        "DELETE FROM auctions.shipping_cities WHERE id = :'id';",
        'id',
        id,
      )

    const { seller, editor, own, decisions, pending } = await submitForReview([
      destination,
    ]).finally(removeCity)

    await problem(
      await write(
        decisions,
        'POST',
        editor,
        { decision: 'approve' },
        pending.etag,
      ),
      422,
      'VALIDATION_FAILED',
    )
    assert.deepEqual(await listing(await get(own, seller)), pending)
    const correction = await write(
      decisions,
      'POST',
      editor,
      { decision: 'request_changes', reason: 'Направление больше недоступно' },
      pending.etag,
    )

    assert.equal(correction.status, 201)
    await correction.body?.cancel()
    assert.equal(
      (await listing(await get(own, seller))).body.status,
      'changes_requested',
    )
  },
)

test(
  'changing the default city keeps seller access and never rewrites listings or replayed creates',
  { skip: !isStorageEnabled, timeout: 40_000 },
  async () => {
    const {
      seller,
      editor,
      own,
      decisions,
      pending,
      details,
      useDefault,
      createKey,
    } = await submitForReview()

    const profilePath = '/api/v1/me/seller-profile'
    const profile = await get(profilePath, seller)
    const etag = profile.headers.get('etag')
    assert.ok(etag)
    const { displayName, phone, acceptsDispatchTerms, version } =
      await profile.json()

    const change = {
      displayName,
      phone,
      acceptsDispatchTerms,
      shippingCityId: otherCity,
    }

    const updated = await write(profilePath, 'PUT', seller, change, etag)
    assert.equal(updated.status, 200)
    const current = await updated.json()
    assert.equal(current.status, 'approved')
    assert.equal(current.shippingCityId, otherCity)
    assert.equal(current.version, version + 1)
    await problem(
      await write(profilePath, 'PUT', seller, change, etag),
      412,
      'RESOURCE_VERSION_CONFLICT',
    )
    assert.deepEqual(await listing(await get(own, seller)), pending)
    const approval = await write(
      decisions,
      'POST',
      editor,
      { decision: 'approve' },
      pending.etag,
    )

    assert.equal(approval.status, 201)
    await approval.body?.cancel()
    const approved = await listing(await get(own, seller))
    assert.deepEqual(approved.body.details, details)
    assert.equal(approved.body.status, 'approved')
    assert.deepEqual(
      await listing(
        await write(
          ownerPath,
          'POST',
          seller,
          useDefault,
          undefined,
          createKey,
        ),
      ),
      approved,
    )

    const next = await listing(
      await write(ownerPath, 'POST', seller, useDefault),
      201,
    )

    assert.equal(next.body.details.shippingCityId, otherCity)
    const path = ownerPath + '/' + next.body.id
    await problem(
      await write(path, 'PUT', seller, useDefault, next.etag),
      400,
      'INVALID_REQUEST',
    )
    const edited = await listing(
      await write(path, 'PUT', seller, details, next.etag),
    )

    assert.equal(edited.body.status, 'draft')
    assert.deepEqual(edited.body.details, details)
    const explicit = await listing(
      await write(ownerPath, 'POST', seller, details),
      201,
    )

    assert.deepEqual(explicit.body.details, details)

    const nextETag = updated.headers.get('etag')
    assert.ok(nextETag)
    const reset = await write(
      profilePath,
      'PUT',
      seller,
      { ...change, shippingCityId: sellerCityId },
      nextETag,
    )

    assert.equal(reset.status, 200)
    await reset.body?.cancel()
    assert.deepEqual(await listing(await get(own, seller)), approved)
    assert.deepEqual(await listing(await get(path, seller)), edited)

    const resetETag = reset.headers.get('etag')
    assert.ok(resetETag)
    const newContact = await write(
      profilePath,
      'PUT',
      seller,
      { ...change, phone: '+70000000001' },
      resetETag,
    )

    assert.equal(newContact.status, 200)
    assert.equal((await newContact.json()).status, 'pending_review')
    await problem(
      await write(ownerPath, 'POST', seller, useDefault),
      403,
      'FORBIDDEN',
    )
  },
)

test(
  'only shipping edits resubmit pending and approved listings and invalidate old reviews',
  { skip: !isStorageEnabled, timeout: 40_000 },
  async () => {
    const { seller, editor, own, decisions, pending, details } =
      await submitForReview()

    const moved = { ...details, shippingCityId: otherCity }
    const approve = (etag: string, key = randomUUID()) =>
      write(decisions, 'POST', editor, { decision: 'approve' }, etag, key)

    await problem(
      await write(
        own,
        'PUT',
        seller,
        { ...moved, title: 'Другой товар' },
        pending.etag,
      ),
      409,
      'STATE_CONFLICT',
    )
    await problem(
      await write(
        own,
        'PUT',
        seller,
        { ...moved, shippingCityId: randomUUID() },
        pending.etag,
      ),
      422,
      'VALIDATION_FAILED',
    )
    const changed = await listing(
      await write(own, 'PUT', seller, moved, pending.etag),
    )

    assert.deepEqual(changed.body.details, moved)
    assert.equal(changed.body.version, pending.body.version + 1)
    assert.equal(changed.body.status, 'submitted')
    await problem(await approve(pending.etag), 412, 'RESOURCE_VERSION_CONFLICT')
    const key = randomUUID()
    const result = await approve(changed.etag, key)
    assert.equal(result.status, 201)
    const decision = await result.json()
    const approved = await listing(await get(own, seller))
    assert.equal(approved.body.status, 'approved')
    const revised = {
      ...moved,
      destinations: [
        { destinationCityId: sellerCityId, priceMinor: 8000, estimatedDays: 5 },
      ],
    }

    await problem(
      await write(
        own,
        'PUT',
        seller,
        { ...revised, startPriceMinor: 10 },
        approved.etag,
      ),
      409,
      'STATE_CONFLICT',
    )
    await problem(
      await write(own, 'PUT', seller, moved, approved.etag),
      409,
      'STATE_CONFLICT',
    )
    const editKey = randomUUID()
    const replace = () =>
      write(own, 'PUT', seller, revised, approved.etag, editKey)

    const resubmitted = await listing(await replace())
    assert.equal(resubmitted.body.status, 'submitted')
    assert.equal(resubmitted.body.version, approved.body.version + 1)
    assert.deepEqual(resubmitted.body.details, revised)
    assert.deepEqual(await listing(await replace()), resubmitted)
    const replay = await approve(changed.etag, key)
    assert.equal(replay.status, 200)
    assert.deepEqual(await replay.json(), decision)
    assert.deepEqual(await listing(await get(own, seller)), resubmitted)
    await problem(
      await approve(approved.etag),
      412,
      'RESOURCE_VERSION_CONFLICT',
    )
    await problem(
      await write(
        own + '/submissions',
        'POST',
        seller,
        undefined,
        resubmitted.etag,
      ),
      409,
      'STATE_CONFLICT',
    )
    const latest = await approve(resubmitted.etag)
    assert.equal(latest.status, 201)
    assert.notEqual((await latest.json()).id, decision.id)
    const reviewed = await listing(await get(own, seller))
    assert.equal(reviewed.body.status, 'approved')

    const edits = await Promise.all([
      write(own, 'PUT', seller, moved, reviewed.etag),
      write(own, 'PUT', seller, details, reviewed.etag),
    ])

    const saved = edits.find((response) => response.status === 200)
    const stale = edits.find((response) => response.status === 412)
    assert.ok(saved && stale)
    await problem(stale, 412, 'RESOURCE_VERSION_CONFLICT')
    const current = await listing(saved)
    assert.equal(current.body.version, reviewed.body.version + 1)
    assert.equal(current.body.status, 'submitted')
    assert.deepEqual(await listing(await get(own, seller)), current)
    const rejected = await write(
      decisions,
      'POST',
      editor,
      { decision: 'reject', reason: 'Маршрут недоступен' },
      current.etag,
    )

    assert.equal(rejected.status, 201)
    await rejected.body?.cancel()
    const closed = await listing(await get(own, seller))
    await problem(
      await write(own, 'PUT', seller, revised, closed.etag),
      409,
      'STATE_CONFLICT',
    )
  },
)
