import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createOrdersInbox } from '../../../services/deals/dist/plugins/orders-consumer.js'

const { Pool } = createRequire(
  new URL('../../../services/deals/package.json', import.meta.url),
)('pg')
const [outcomeId, buyerId, orderId, payBy] = process.argv.slice(2)

function lookup(id, token) {
  return fetch('http://127.0.0.1:3002/internal/orders/lookup', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ outcomeId, buyerId: id }),
  })
}

const token = process.env.DEALS_ORDER_LOOKUP_TOKEN
assert.equal(
  (await lookup(buyerId, process.env.DEALS_AUCTIONS_AUTH_TOKEN)).status,
  403,
)
assert.equal((await lookup(crypto.randomUUID(), token)).status, 404)
const response = await lookup(buyerId, token)
assert.equal(response.status, 200)
assert.deepEqual(await response.json(), { orderId, payBy })

const pool = new Pool({ connectionString: process.env.DEALS_DATABASE_URL })

try {
  const snapshot = async () => {
    const { rows } = await pool.query(
      `SELECT i.envelope, o.title, o.contents, o.delivery_quote_id, o.version, o.fulfillment_contact
       FROM deals.message_inbox i JOIN deals.orders o ON o.outcome_id = i.id
       WHERE i.consumer = 'auction.orders' AND i.id = $1 AND i.processed_at IS NOT NULL AND o.id = $2`,
      [outcomeId, orderId],
    )
    assert.equal(rows.length, 1)

    return rows[0]
  }

  const before = await snapshot()
  const sale = before.envelope.payload
  assert.equal(before.title, sale.title)
  assert.equal(before.contents, sale.contents)
  assert.equal(before.delivery_quote_id, sale.deliveryQuoteId)
  assert.ok(before.fulfillment_contact)

  // Повтор после редактирования контакта и конфликт одного ID с другим содержимым.
  const inbox = createOrdersInbox(pool)
  assert.equal(await inbox.receive(before.envelope), 'duplicate')
  assert.equal(
    await inbox.receive({
      ...before.envelope,
      payload: { ...sale, title: 'Другой предмет' },
    }),
    'idConflict',
  )
  assert.deepEqual(await snapshot(), before)
} finally {
  await pool.end()
}
