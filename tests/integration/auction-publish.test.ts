import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import type { components } from '../../packages/api-client/src/types.js'
import { createBuyerSession, type TestSession } from '../auth-fixture.js'
import { runFixtureSql } from '../fixture.js'
import {
  get,
  listing,
  problem,
  submitForReview,
  write,
} from '../listing-fixture.js'
import {
  createTestEditor,
  raceOnAuction,
  raceOnListing,
  reviewDuringAccountChange,
} from '../seller-fixture.js'
import { isStorageEnabled, publicOrigin } from '../storage-fixture.js'

type Draft = components['schemas']['AuctionDraft']
type DraftPage = components['schemas']['AuctionDraftPage']
type DraftListing = components['schemas']['AuctionDraftListing']
type ListingInput = components['schemas']['ListingInput']
const path = '/api/v1/editor/auctions'
const confirmation = { sellerTermsConfirmed: true }
const withStorage = { skip: !isStorageEnabled, timeout: 60_000 }

function input(listings: DraftListing[] = []) {
  return {
    title: 'Зимняя коллекция',
    description: 'Предметы разных лет',
    timeZone: 'Europe/Moscow',
    startsAt: '2099-12-01T10:00:00.000Z',
    rules: {
      initialDurationSeconds: 90,
      extensionWindowSeconds: 20,
      maximumDurationSeconds: 300,
    },
    listings,
  }
}

async function draft(response: Response, expectedStatus = 200) {
  assert.equal(response.status, expectedStatus)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  const body = (await response.json()) as Draft
  const etag = response.headers.get('etag')
  assert.equal(etag, '"v' + body.version + '"')
  assert.ok(etag)

  return { body, etag, url: path + '/' + body.id }
}

async function createDraft(editor: TestSession, listings: DraftListing[]) {
  const created = await draft(
    await write(path, 'POST', editor, input(listings)),
    201,
  )

  assert.deepEqual(created.body.details.listings, listings)

  return created
}

function publish(
  editor: TestSession,
  auction: { url: string; etag: string },
  key = randomUUID(),
) {
  return write(
    auction.url + '/publications',
    'POST',
    editor,
    confirmation,
    auction.etag,
    key,
  )
}

async function approved(
  destinations?: ListingInput['destinations'],
  existing?: { seller: TestSession; editor: TestSession },
) {
  const submitted = await submitForReview(destinations, existing)
  const { editor, seller, own, decisions, pending } = submitted
  const review = await write(
    decisions,
    'POST',
    editor,
    { decision: 'approve' },
    pending.etag,
  )

  assert.equal(review.status, 201)
  await review.body?.cancel()
  const item = await listing(await get(own, seller))

  const { id, version } = item.body

  return { ...submitted, item, id, selected: { id, version } }
}

async function checkPublicPhoto(lotId: string, privateId: string) {
  const key = runFixtureSql(
    "SELECT public_key FROM auctions.lot_photos WHERE lot_id=:'id' AND position=1;",
    'id',
    lotId,
  )

  assert.match(key, /^lot-photos\/[a-f0-9-]{36}$/)
  assert.ok(!key.includes(privateId))
  const deadline = Date.now() + 15_000

  while (Date.now() < deadline) {
    const response = await fetch(publicOrigin + '/auction-public/' + key, {
      signal: AbortSignal.timeout(2000),
    })

    if (response.ok) {
      assert.equal(response.headers.get('content-type'), 'image/webp')
      const bytes = Buffer.from(await response.arrayBuffer())
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')

      return
    }

    await response.body?.cancel()
    await delay(250)
  }

  assert.fail('Public photo was not delivered')
}

test('editor drafts enforce MFA, CSRF, versioning, pagination and replay', async () => {
  const editor = createTestEditor()
  const buyer = createBuyerSession()
  const key = randomUUID()
  const details = input()
  await problem(await get(path), 401, 'SESSION_REQUIRED')
  await problem(await get(path, buyer), 403, 'FORBIDDEN')
  await problem(await write(path, 'POST', buyer, details), 403, 'FORBIDDEN')
  await problem(
    await write(path, 'POST', { ...editor, csrfToken: 'bad' }, details),
    403,
    'FORBIDDEN',
  )

  for (const body of [
    { ...details, title: '   ' },
    { ...details, timeZone: 'Not/AZone' },
    { ...details, rules: { ...details.rules, maximumDurationSeconds: 30 } },
    input([{ id: randomUUID(), version: 1 }]),
  ]) {
    await problem(
      await write(path, 'POST', editor, body),
      422,
      'VALIDATION_FAILED',
    )
  }

  const created = await draft(
    await write(path, 'POST', editor, details, undefined, key),
    201,
  )

  assert.equal(created.body.publicAuctionId, null)
  assert.deepEqual(created.body.details, details)
  assert.deepEqual(
    await draft(await write(path, 'POST', editor, details, undefined, key)),
    created,
  )
  await problem(
    await write(
      path,
      'POST',
      editor,
      { ...details, title: 'Другое' },
      undefined,
      key,
    ),
    409,
    'IDEMPOTENCY_KEY_REUSED',
  )
  await problem(await get(created.url), 401, 'SESSION_REQUIRED')
  await problem(await publish(editor, created), 422, 'VALIDATION_FAILED')
  await problem(
    await write(created.url, 'PUT', editor, details),
    428,
    'PRECONDITION_REQUIRED',
  )

  const updated = { ...details, startsAt: '2099-12-02T13:00:00.123999+03:00' }
  const replaceKey = randomUUID()
  const replace = () =>
    write(created.url, 'PUT', editor, updated, created.etag, replaceKey)

  const second = await draft(await replace())
  assert.equal(second.body.version, 2)
  assert.deepEqual(second.body.details, {
    ...details,
    startsAt: '2099-12-02T10:00:00.123Z',
  })
  assert.deepEqual(await draft(await replace()), second)
  const stale = await publish(editor, created)
  assert.equal(stale.headers.get('etag'), second.etag)
  await problem(stale, 412, 'RESOURCE_VERSION_CONFLICT')

  await createDraft(editor, [])
  const page = await get(path + '?status=draft&limit=1', editor)
  const { data, pagination } = await page.json()
  assert.equal(data.length, 1)
  assert.ok(pagination.nextCursor)
  const next = await get(
    path + '?status=draft&limit=1&cursor=' + pagination.nextCursor,
    editor,
  )

  const nextPage = await next.json()
  assert.notEqual(nextPage.data[0].id, data[0].id)
  await problem(
    await get(
      path + '?status=published&cursor=' + pagination.nextCursor,
      editor,
    ),
    400,
    'INVALID_REQUEST',
  )
})

test(
  'competing publications preserve order, assign once, queue one email per seller and withdraw once',
  withStorage,
  async () => {
    const first = await approved()
    const { editor, seller } = first
    const second = await approved(undefined, first)
    const a = await createDraft(editor, [second.selected, first.selected])
    const b = await createDraft(editor, [first.selected, second.selected])
    const profilePath = '/api/v1/me/seller-profile'
    const profile = await get(profilePath, seller)
    const profileETag = profile.headers.get('etag')
    assert.ok(profileETag)
    const { displayName, phone, acceptsDispatchTerms } = await profile.json()
    const changed = await write(
      profilePath,
      'PUT',
      seller,
      {
        displayName,
        phone,
        acceptsDispatchTerms,
        shippingCityId: '60000000-0000-4000-8000-000000000002',
      },
      profileETag,
    )

    assert.equal(changed.status, 200)
    assert.equal((await changed.json()).status, 'approved')
    const keys = [randomUUID(), randomUUID()] as const
    const requests = await raceOnListing(
      first.id,
      () => publish(editor, a, keys[0]),
      () => publish(editor, b, keys[1]),
    )

    const [winner, loser, index] =
      requests[0].status === 201 ? ([a, b, 0] as const) : ([b, a, 1] as const)

    const response = requests[index]
    assert.equal(response.status, 201)
    const published = await response.json()
    assert.equal(published.auctionId, winner.body.id)
    assert.equal(published.publicUrl, '/auctions/' + winner.body.id)
    const conflict = requests[index === 0 ? 1 : 0]
    assert.equal(conflict.headers.get('etag'), loser.etag)
    await problem(conflict, 409, 'STATE_CONFLICT')
    assert.deepEqual(await draft(await get(loser.url, editor)), loser)
    const live = await draft(await get(winner.url, editor))
    assert.equal(live.body.publicAuctionId, published.auctionId)
    assert.equal(live.body.status, 'published')

    for (const status of [undefined, 'draft', 'published'] as const) {
      const url = status ? path + '?status=' + status : path
      const page = await get(url, editor)
      assert.equal(page.status, 200)
      const { data } = (await page.json()) as DraftPage

      for (const expected of [loser.body, live.body]) {
        const row = data.find(({ id }) => id === expected.id)
        const isVisible = status === undefined || status === expected.status
        assert.deepEqual(row, isVisible ? expected : undefined)
      }
    }

    const replay = await publish(editor, winner, keys[index])
    assert.equal(replay.status, 200)
    assert.deepEqual(await replay.json(), published)
    await problem(
      await write(winner.url, 'PUT', editor, input(), live.etag),
      409,
      'STATE_CONFLICT',
    )
    const order = runFixtureSql(
      "SELECT listing_id FROM auctions.lots WHERE auction_id=:'id' ORDER BY position;",
      'id',
      winner.body.id,
    )

    assert.deepEqual(
      order.split('\n'),
      winner.body.details.listings.map(({ id }) => id),
    )
    assert.deepEqual(live.body.details.listings, winner.body.details.listings)
    assert.equal(
      runFixtureSql(
        "SELECT count(*) FROM auctions.lots WHERE auction_id=:'id';",
        'id',
        loser.body.id,
      ),
      '0',
    )
    assert.equal(
      runFixtureSql(
        `SELECT count(*) FROM auctions.publication_notifications n JOIN auctions.message_outbox o ON n.id=o.id
    WHERE n.auction_id=:'id' AND o.exchange='auction.email.notifications' AND o.envelope->>'type'='notification.send'
      AND o.envelope->'payload'=jsonb_build_object('source','auctions','notificationId',n.id);`,
        'id',
        winner.body.id,
      ),
      '1',
    )

    const assigned = await listing(await get(first.own, seller))
    assert.equal(assigned.body.status, 'assigned')
    assert.equal(assigned.body.assignedAuctionId, winner.body.id)
    const lotId = assigned.body.publicLotId
    assert.ok(lotId)
    assert.equal(
      runFixtureSql(
        "SELECT details->>'shippingCityId' FROM auctions.lots WHERE id=:'id';",
        'id',
        lotId,
      ),
      first.details.shippingCityId,
    )
    await checkPublicPhoto(lotId, first.details.photoIds[0]!)
    await problem(
      await write(
        first.own,
        'PUT',
        seller,
        {
          ...first.details,
          shippingCityId: '60000000-0000-4000-8000-000000000002',
        },
        assigned.etag,
      ),
      409,
      'STATE_CONFLICT',
    )
    const url = '/api/v1/editor/lots/' + lotId + '/withdrawals'
    const body = { expectedLotVersion: 1, reason: 'Внутренний комментарий' }
    await problem(
      await write(url, 'POST', editor, { ...body, expectedLotVersion: 2 }),
      409,
      'STATE_CONFLICT',
    )
    // Предыдущая версия передаёт только текст. Откатываем пробу перед реальным снятием.
    const legacyReason = 'Лот снят редактором до открытия торгов'
    assert.equal(
      runFixtureSql(
        `BEGIN;
         INSERT INTO auctions.lot_withdrawals (id, lot_id, editor_account_id, reason, public_reason)
         SELECT gen_random_uuid(), l.id, a.published_by, 'private', '${legacyReason}'
         FROM auctions.lots l JOIN auctions.auction_events a ON a.id = l.auction_id
         WHERE l.id = :'id'
         RETURNING public_reason_code, reason;
         ROLLBACK;`,
        'id',
        lotId,
      ),
      'lot_withdrawn|private',
    )

    const withdrawKey = randomUUID()
    const withdraw = () =>
      write(url, 'POST', editor, body, undefined, withdrawKey)

    const withdrawal = await withdraw()
    assert.equal(withdrawal.status, 201)
    const outcome = await withdrawal.json()
    assert.equal(outcome.current.status, 'cancelled')
    assert.equal(outcome.current.lotVersion, 2)
    assert.equal(outcome.current.outcome.finalizedAt, outcome.recordedAt)
    assert.ok(!JSON.stringify(outcome).includes(body.reason))
    const repeated = await withdraw()
    assert.equal(repeated.status, 200)
    assert.deepEqual(await repeated.json(), outcome)
    await problem(await write(url, 'POST', editor, body), 409, 'STATE_CONFLICT')
    assert.equal(auctionState(winner.body.id), 'scheduled|2')
    assert.equal(
      runFixtureSql(
        "SELECT reason, public_reason_code, public_reason FROM auctions.lot_withdrawals WHERE lot_id=:'id';",
        'id',
        lotId,
      ),
      body.reason + '|lot_withdrawn|' + legacyReason,
    )
  },
)

function auctionState(id: string) {
  return runFixtureSql(
    "SELECT status, public_version FROM auctions.auction_events WHERE id=:'id';",
    'id',
    id,
  )
}

test(
  'concurrent withdrawals cancel a scheduled auction exactly once and preserve its publication',
  withStorage,
  async () => {
    const first = await approved()
    const second = await approved(undefined, first)
    const auction = await createDraft(first.editor, [
      first.selected,
      second.selected,
    ])

    const publication = await publish(first.editor, auction)
    assert.equal(publication.status, 201)
    const { auctionId } = await publication.json()
    const lotIds = runFixtureSql(
      "SELECT id FROM auctions.lots WHERE auction_id=:'id' ORDER BY position;",
      'id',
      auctionId,
    ).split('\n')

    assert.equal(lotIds.length, 2)
    const body = { expectedLotVersion: 1, reason: 'Закрытый комментарий' }
    const editors = [first.editor, createTestEditor()]
    const commands = lotIds.map((id, index) => {
      const key = randomUUID()
      const url = '/api/v1/editor/lots/' + id + '/withdrawals'

      return () => write(url, 'POST', editors[index]!, body, undefined, key)
    })

    const results = await raceOnAuction(auctionId, commands[0]!, commands[1]!)
    let cancellations = 0

    for (const [index, response] of results.entries()) {
      assert.equal(response.status, 201)
      const result = await response.json()
      assert.equal(result.current.status, 'cancelled')
      assert.ok(!JSON.stringify(result).includes(body.reason))

      if (result.current.outcome.publicReasonCode === 'all_lots_withdrawn') {
        cancellations++
      }

      const replay = await commands[index]!()
      assert.equal(replay.status, 200)
      assert.deepEqual(await replay.json(), result)
    }

    assert.equal(cancellations, 1)
    assert.equal(auctionState(auctionId), 'cancelled|3')
    const published = await draft(await get(auction.url, first.editor))
    assert.equal(published.body.status, 'published')
    assert.equal(published.body.publicAuctionId, auctionId)
  },
)

for (const status of ['live', 'paused']) {
  test(
    'withdrawing the last scheduled lot keeps the auction ' + status,
    withStorage,
    async () => {
      const { editor, selected, own, seller } = await approved()
      const auction = await createDraft(editor, [selected])
      const publication = await publish(editor, auction)
      assert.equal(publication.status, 201)
      const { auctionId } = await publication.json()
      const { body } = await listing(await get(own, seller))
      runFixtureSql(
        `UPDATE auctions.auction_events SET status = '${status}' WHERE id=:'id';`,
        'id',
        auctionId,
      )

      const response = await write(
        '/api/v1/editor/lots/' + body.publicLotId + '/withdrawals',
        'POST',
        editor,
        { expectedLotVersion: 1, reason: 'Нет в наличии' },
      )

      assert.equal(response.status, 201)
      const { current } = await response.json()
      assert.equal(current.status, 'cancelled')
      assert.equal(current.outcome.publicReasonCode, 'lot_withdrawn')
      assert.equal(auctionState(auctionId), status + '|2')
    },
  )
}

test(
  'publication waits for the account lock and fails on seller revocation',
  withStorage,
  async () => {
    const { seller, editor, selected } = await approved()
    const auction = await createDraft(editor, [selected])
    const delayed = await reviewDuringAccountChange(
      seller.userId,
      () => publish(editor, auction),
      (execute) =>
        execute(
          "UPDATE auctions.accounts SET seller_approved_at=NULL WHERE id=:'owner';",
        ),
    )

    await problem(delayed, 409, 'STATE_CONFLICT')
    assert.deepEqual(await draft(await get(auction.url, editor)), auction)
  },
)

test(
  'publication rechecks legacy approved prices against bid step and delivery',
  withStorage,
  async () => {
    const { editor, id, selected } = await approved()
    const auction = await createDraft(editor, [selected])

    // Воспроизводим старую заявку, одобренную до проверки сумм с шагом и доставкой.
    for (const step of [2, 1]) {
      runFixtureSql(
        `UPDATE auctions.listings
         SET details = details || jsonb_build_object('startPriceMinor', 9007199254740990, 'bidStepMinor', ${step})
         WHERE id = :'id';`,
        'id',
        id,
      )
      await problem(await publish(editor, auction), 422, 'VALIDATION_FAILED')
      assert.deepEqual(await draft(await get(auction.url, editor)), auction)
    }

    assert.equal(
      runFixtureSql(
        "SELECT count(*) FROM auctions.lots WHERE auction_id=:'id';",
        'id',
        auction.body.id,
      ),
      '0',
    )
  },
)

test(
  'renaming a draft cannot silently accept a re-approved delivery price',
  withStorage,
  async () => {
    const { seller, editor, id, selected, details, item, own, decisions } =
      await approved()

    const auction = await createDraft(editor, [selected])
    const renamed = { ...auction.body.details, title: 'Другое название' }
    const changes = {
      ...details,
      destinations: details.destinations.map((route) => ({
        ...route,
        priceMinor: 120_000,
      })),
    }

    const pending = await listing(
      await write(own, 'PUT', seller, changes, item.etag),
    )

    const decision = await write(
      decisions,
      'POST',
      createTestEditor(),
      { decision: 'approve' },
      pending.etag,
    )

    assert.equal(decision.status, 201)
    await decision.body?.cancel()
    await problem(
      await write(path, 'POST', editor, renamed),
      409,
      'STATE_CONFLICT',
    )
    const stale = await write(auction.url, 'PUT', editor, renamed, auction.etag)
    assert.equal(stale.headers.get('etag'), auction.etag)
    await problem(stale, 409, 'STATE_CONFLICT')
    assert.deepEqual(await draft(await get(auction.url, editor)), auction)
    await problem(await publish(editor, auction), 409, 'STATE_CONFLICT')

    const fresh = await listing(
      await get('/api/v1/editor/listings/' + id, editor),
    )

    assert.ok(fresh.body.version > selected.version)
    assert.equal(fresh.body.details.destinations[0]?.priceMinor, 120_000)
    const reviewed = { id, version: fresh.body.version }
    await problem(
      await write(path, 'POST', editor, input([selected, reviewed])),
      422,
      'VALIDATION_FAILED',
    )
    const key = randomUUID()
    const saved = await draft(
      await write(
        auction.url,
        'PUT',
        editor,
        { ...renamed, listings: [reviewed] },
        auction.etag,
        key,
      ),
    )

    assert.deepEqual(saved.body.details.listings, [reviewed])
    await problem(
      await write(auction.url, 'PUT', editor, renamed, auction.etag, key),
      409,
      'IDEMPOTENCY_KEY_REUSED',
    )
    assert.equal((await publish(editor, saved)).status, 201)
    assert.equal(
      runFixtureSql(
        "SELECT details->'destinations'->0->>'priceMinor' FROM auctions.lots WHERE auction_id=:'id';",
        'id',
        auction.body.id,
      ),
      '120000',
    )
  },
)

test(
  'a removed delivery city blocks publication, and a re-approved route requires refreshing the draft',
  withStorage,
  async () => {
    const city = randomUUID()
    runFixtureSql(
      "INSERT INTO auctions.shipping_cities(id,name) VALUES (:'id','Город');",
      'id',
      city,
    )
    const { seller, editor, id, selected, details, item, own, decisions } =
      await approved([
        { destinationCityId: city, priceMinor: 30, estimatedDays: 2 },
      ])

    const auction = await createDraft(editor, [selected])
    runFixtureSql(
      "DELETE FROM auctions.shipping_cities WHERE id=:'id';",
      'id',
      city,
    )
    await problem(await publish(editor, auction), 409, 'STATE_CONFLICT')
    const changes = {
      ...details,
      destinations: [
        {
          destinationCityId: details.shippingCityId,
          priceMinor: 50,
          estimatedDays: 3,
        },
      ],
    }

    const pending = await listing(
      await write(own, 'PUT', seller, changes, item.etag),
    )

    await problem(await publish(editor, auction), 409, 'STATE_CONFLICT')
    const decision = await write(
      decisions,
      'POST',
      editor,
      { decision: 'approve' },
      pending.etag,
    )

    assert.equal(decision.status, 201)
    await decision.body?.cancel()
    await problem(await publish(editor, auction), 409, 'STATE_CONFLICT')
    const reviewed = await listing(
      await get('/api/v1/editor/listings/' + id, editor),
    )

    const updated = input([{ id, version: reviewed.body.version }])
    const previous = await draft(
      await write(
        auction.url,
        'PUT',
        editor,
        { ...updated, startsAt: '2000-01-01T00:00:00.000Z' },
        auction.etag,
      ),
    )

    await problem(await publish(editor, previous), 422, 'VALIDATION_FAILED')
    const current = await draft(
      await write(auction.url, 'PUT', editor, updated, previous.etag),
    )

    assert.equal((await publish(editor, current)).status, 201)
  },
)

test(
  'concurrent delivery edit and publication cannot both succeed',
  withStorage,
  async () => {
    const { editor, id, selected, details, own, seller, item } =
      await approved()

    const auction = await createDraft(editor, [selected])
    const replacement = {
      ...details,
      destinations: [
        {
          destinationCityId: details.shippingCityId,
          priceMinor: 10,
          estimatedDays: 3,
        },
      ],
    }

    const [published, changed] = await raceOnListing(
      id,
      () => publish(editor, auction),
      () => write(own, 'PUT', seller, replacement, item.etag),
    )

    const current = await listing(await get(own, seller))
    const saved = await draft(await get(auction.url, editor))
    const counts = runFixtureSql(
      `SELECT
         (SELECT count(*) FROM auctions.lots WHERE auction_id = :'id'),
         (SELECT count(*) FROM auctions.publication_notifications n
          JOIN auctions.message_outbox o ON o.id = n.id WHERE n.auction_id = :'id');`,
      'id',
      auction.body.id,
    )

    if (published.status === 201) {
      await problem(changed, 412, 'RESOURCE_VERSION_CONFLICT')
      assert.equal(saved.body.status, 'published')
      assert.equal(counts, '1|1')
      assert.equal(current.body.status, 'assigned')
      assert.equal(current.body.assignedAuctionId, auction.body.id)
      assert.deepEqual(current.body.details, details)
    } else {
      await problem(published, 409, 'STATE_CONFLICT')
      assert.deepEqual(saved, auction)
      assert.equal(counts, '0|0')
      assert.equal(changed.status, 200)
      assert.equal(current.body.status, 'submitted')
      assert.equal(current.body.publicLotId, null)
      assert.deepEqual(current.body.details, replacement)
    }
  },
)
