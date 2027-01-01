import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { components } from '../packages/api-client/src/types.js'
import { createBuyerSession, type TestSession } from './auth-fixture.js'
import { approve, publish, read } from './catalog-fixture.js'
import { origin, runFixtureSql } from './fixture.js'
import { write } from './listing-fixture.js'

type Schemas = components['schemas']

export async function publishedLot() {
  const { editor, seller, selected } = await approve()
  const { path, auctionId } = await publish(editor, [selected])
  const queue = await read<Schemas['LotSummaryPage']>(path + '/lots')
  const lot = queue.data[0]
  assert.ok(lot)

  return {
    path,
    auctionId,
    lotId: lot.id,
    lotPath: '/api/v1/lots/' + lot.id,
    startPrice: lot.startPriceMinor,
    seller,
  }
}

// Тесты ставок задают точные границы вручную. Планировщик проверяется отдельно.
export function openLot(lotId: string, remainingSeconds = 90) {
  runFixtureSql(
    `BEGIN;
     UPDATE auctions.auction_events SET status = 'live', public_version = public_version + 1
     WHERE id = (SELECT auction_id FROM auctions.lots WHERE id = :'id');
     UPDATE auctions.lots SET status = 'open', version = version + 1,
       opened_at = now() - interval '90 seconds' + make_interval(secs => ${remainingSeconds}),
       ends_at = now() + make_interval(secs => ${remainingSeconds}),
       hard_ends_at = now() + interval '210 seconds' + make_interval(secs => ${remainingSeconds})
     WHERE id = :'id';
     COMMIT;`,
    'id',
    lotId,
  )
}

export async function bidder(
  lotPath: string,
  pickupPointId = '62000000-0000-4000-8000-000000000001',
  session = createBuyerSession(),
) {
  const response = await write(lotPath + '/delivery-quotes', 'POST', session, {
    pickupPointId,
  })

  assert.equal(response.status, 201)
  const quote: Schemas['DeliveryQuote'] = await response.json()

  return { session, quote }
}

export function bidPath(lotPath: string) {
  return lotPath + '/bid-requests/' + randomUUID()
}

// UUID в пути служит ключом повтора. Отдельный Idempotency-Key не нужен.
export function submitBid(
  path: string,
  session: TestSession,
  intent: Schemas['BidIntent'] | string,
) {
  return fetch(origin + path, {
    method: 'PUT',
    headers: {
      origin,
      cookie: session.cookie,
      'x-csrf-token': session.csrfToken,
      'content-type': 'application/json',
    },
    body: typeof intent === 'string' ? intent : JSON.stringify(intent),
  })
}

export async function bidResponse(
  response: Response,
  status = 201,
): Promise<Schemas['BidResponse']> {
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)

  if (status === 201) {
    assert.equal(
      response.headers.get('location'),
      new URL(response.url).pathname,
    )
  }

  return response.json()
}
