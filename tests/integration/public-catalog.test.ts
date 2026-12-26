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
import { approveSeller } from '../seller-fixture.js'
import { isStorageEnabled } from '../storage-fixture.js'

type Schemas = components['schemas']
const auctions = '/api/v1/auctions'
const lots = '/api/v1/lots/'
const drafts = '/api/v1/editor/auctions'
const withStorage = { skip: !isStorageEnabled, timeout: 60_000 }

const details = {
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

async function read<T>(path: string, session?: TestSession): Promise<T> {
  const response = await get(path, session)
  assert.equal(response.status, 200, path)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)

  return response.json()
}

async function approve(existing?: {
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

async function publish(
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

async function auctionPages(limit: number, status?: 'scheduled') {
  const path =
    auctions + '?limit=' + limit + (status ? '&status=' + status : '')

  const ids = new Set<string>()
  let cursor: string | null = null
  let firstCursor: string | null = null

  do {
    const url = cursor ? path + '&cursor=' + cursor : path
    const page: Schemas['AuctionSummaryPage'] = await read(url)

    assert.ok(page.data.length <= limit)

    for (const { id } of page.data) {
      assert.ok(!ids.has(id), 'Duplicate auction across pages')
      ids.add(id)
    }

    cursor = page.pagination.nextCursor
    firstCursor ??= cursor
    assert.ok(!cursor || page.data.length > 0)
  } while (cursor)

  return { ids, firstCursor }
}

async function readyPhoto(path: string) {
  const deadline = Date.now() + 15_000

  while (Date.now() < deadline) {
    const lot = await read<Schemas['Lot']>(path)
    const url = lot.photoUrls[0]

    if (url) {
      return url
    }

    await delay(200)
  }

  assert.fail('Catalog did not publish the lot photo')
}

test('catalog rejects invalid filters and hides unknown resources', async () => {
  await problem(
    await get(auctions + '?status=completed'),
    400,
    'INVALID_REQUEST',
  )
  await problem(await get(auctions + '?limit=101'), 400, 'INVALID_REQUEST')
  await problem(await get(auctions + '?cursor=broken'), 400, 'INVALID_REQUEST')
  await problem(await get(lots + randomUUID()), 404, 'NOT_FOUND')
})

test(
  'anonymous catalog orders auctions and lots and isolates signed cursors',
  withStorage,
  async () => {
    const first = await approve()
    const second = await approve(first)
    const third = await approve(first)
    const earlier = await approve(first)
    const { editor, seller } = first
    const a = await publish(editor, [second.selected, first.selected])
    const b = await publish(editor, [third.selected])

    // Добавляем постороннюю публикацию перед парой с одинаковым временем старта.
    const extra = await publish(
      editor,
      [earlier.selected],
      '2079-02-01T10:00:00.000Z',
    )

    const path = auctions + '?status=scheduled&limit=1'
    const { ids: scheduled, firstCursor: cursor } = await auctionPages(
      1,
      'scheduled',
    )

    assert.ok(cursor)
    const expected = [extra.auctionId, ...[a.auctionId, b.auctionId].sort()]
    assert.deepEqual(
      [...scheduled].filter((id) => expected.includes(id)),
      expected,
    )
    await problem(
      await get(auctions + '?status=live&cursor=' + cursor),
      400,
      'INVALID_REQUEST',
    )
    await problem(
      await get(path + '&cursor=' + cursor + 'x'),
      400,
      'INVALID_REQUEST',
    )

    const auction = await read<Schemas['Auction']>(a.path)
    assert.deepEqual(auction, {
      id: a.auctionId,
      ...details,
      status: 'scheduled',
      publicUrl: a.publicUrl,
      publicReason: null,
      resumeAt: null,
    })
    assert.deepEqual(await read(a.path, seller), auction)
    const queuePath = a.path + '/lots?limit=1'
    const queue = await read<Schemas['LotSummaryPage']>(queuePath)
    const next = queue.pagination.nextCursor
    assert.ok(next)
    const more = await read<Schemas['LotSummaryPage']>(
      queuePath + '&cursor=' + next,
    )

    assert.equal(more.pagination.nextCursor, null)
    const ids = await Promise.all(
      [second, first].map(
        async (item) =>
          (await listing(await get(item.own, seller))).body.publicLotId,
      ),
    )

    assert.deepEqual(
      [...queue.data, ...more.data].map((item) => [item.id, item.position]),
      [
        [ids[0], 1],
        [ids[1], 2],
      ],
    )
    await problem(
      await get(b.path + '/lots?cursor=' + next),
      400,
      'INVALID_REQUEST',
    )
    await problem(
      await get(queuePath + '&cursor=' + cursor),
      400,
      'INVALID_REQUEST',
    )

    for (const [index, id] of ids.entries()) {
      const removed = await write(
        '/api/v1/editor/lots/' + id + '/withdrawals',
        'POST',
        editor,
        { expectedLotVersion: 1, reason: 'Внутренний комментарий' },
      )

      assert.equal(removed.status, 201)
      const withdrawal = await removed.json()
      const { live } = await read<Schemas['Lot']>(lots + id)
      assert.deepEqual(live, withdrawal.current)
      assert.equal(
        live.outcome?.publicReasonCode,
        index === 0 ? 'lot_withdrawn' : 'all_lots_withdrawn',
      )
      assert.equal(
        live.outcome?.publicReason,
        index === 0
          ? 'The editor withdrew this lot before bidding opened'
          : 'The auction was cancelled before it started because all lots were withdrawn',
      )
      assert.doesNotMatch(JSON.stringify(live), /Внутренний комментарий/)
    }

    const cancelled = await read<Schemas['Auction']>(a.path)
    assert.equal(cancelled.status, 'cancelled')
    assert.equal(cancelled.publicReasonCode, 'all_lots_withdrawn')
    assert.equal(
      cancelled.publicReason,
      'The auction was cancelled before it started because all lots were withdrawn',
    )
    const after = await read<Schemas['LotSummaryPage']>(a.path + '/lots')
    assert.deepEqual(
      after.data.map((item) => item.status),
      ['cancelled', 'cancelled'],
    )
    runFixtureSql(
      "UPDATE auctions.auction_events SET status='completed' WHERE id=:'id';",
      'id',
      b.auctionId,
    )
    const active = await auctionPages(100)
    assert.ok(!active.ids.has(a.auctionId))
    assert.ok(!active.ids.has(b.auctionId))
    assert.equal((await read<Schemas['Auction']>(b.path)).status, 'completed')
  },
)

test(
  'public lot exposes only published fields, approved name and ready WebP copies',
  withStorage,
  async () => {
    const seller = createBuyerSession()
    const displayName = 'Коллекционер ' + randomUUID()
    const editor = await approveSeller(seller, displayName)
    const { details: item, selected, own } = await approve({ seller, editor })
    const { path, auctionId } = await publish(editor, [selected])
    const { body } = await listing(await get(own, seller))
    const id = body.publicLotId
    assert.ok(id)
    const lotPath = lots + id
    const url = await readyPhoto(lotPath)
    assert.match(url, /^\/media\/lot-photos\/[0-9a-f-]{36}$/)
    assert.ok(!url.includes(item.photoIds[0]!))
    const photo = await get(url + '?list-type=2', seller)
    assert.equal(photo.status, 200)
    assert.equal(photo.headers.get('content-type'), 'image/webp')
    assert.equal(photo.headers.get('x-amz-meta-sha256'), null)
    assert.equal(
      Buffer.from(await photo.arrayBuffer()).toString('ascii', 8, 12),
      'WEBP',
    )
    assert.equal(
      (await get('/media/listing-photos/' + item.photoIds[0])).status,
      404,
    )

    runFixtureSql(
      `UPDATE auctions.seller_profiles SET display_name = 'Новое имя', status = 'pending_review'
    WHERE id = (SELECT seller_id FROM auctions.lots WHERE id = :'id');`,
      'id',
      id,
    )
    const categories = await read<Schemas['CategoryPage']>('/api/v1/categories')
    const lot = await read<Schemas['Lot']>(lotPath)
    assert.deepEqual(lot, {
      id,
      auctionId,
      position: 1,
      title: item.title,
      description: item.description,
      condition: item.condition,
      provenance: item.provenance,
      contents: item.contents,
      photoUrls: [url],
      seller: { displayName },
      category: categories.data.find(
        (category) => category.id === item.categoryId,
      ),
      startPriceMinor: item.startPriceMinor,
      bidStepMinor: item.bidStepMinor,
      publicUrl: '/lots/' + id,
      live: {
        lotId: id,
        lotVersion: 1,
        status: 'scheduled',
        currentPriceMinor: null,
        nextBidMinor: null,
        endsAt: null,
        hardEndsAt: null,
        outcome: null,
      },
    })
    const queue = await read<Schemas['LotSummaryPage']>(path + '/lots')
    assert.equal(queue.data[0]?.thumbnailUrl, url)

    // Удерживаем задание до окончания проверок, чтобы не зависеть от скорости публикации.
    runFixtureSql(
      `UPDATE auctions.lot_photos SET published_at=NULL, next_attempt_at=now() + interval '1 hour' WHERE lot_id=:'id';`,
      'id',
      id,
    )
    const pending = await read<Schemas['Lot']>(lotPath)
    assert.deepEqual(pending.photoUrls, [])
    const pendingQueue = await read<Schemas['LotSummaryPage']>(path + '/lots')
    assert.equal(pendingQueue.data[0]?.thumbnailUrl, null)
    runFixtureSql(
      "UPDATE auctions.lot_photos SET next_attempt_at=now() WHERE lot_id=:'id';",
      'id',
      id,
    )
    assert.equal(await readyPhoto(lotPath), url)

    // Старая версия сервиса могла создать лот после миграции 014 без снимка имени.
    runFixtureSql(
      "UPDATE auctions.lots SET details = details - 'sellerDisplayName' WHERE id = :'id';",
      'id',
      id,
    )
    assert.equal(
      (await read<Schemas['Lot']>(lotPath)).seller.displayName,
      'Продавец',
    )
  },
)
