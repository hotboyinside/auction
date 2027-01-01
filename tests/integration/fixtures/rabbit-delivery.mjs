import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import {
  rabbitEventTypes,
  rabbitExchanges,
} from '../../../packages/event-contracts/dist/index.js'
import { withTransaction } from '../../../packages/postgres/dist/index.js'
import {
  createInbox,
  createOutbox,
  createRabbitPublisher,
  handleRabbitDelivery,
  PublishError,
} from '../../../packages/messaging/dist/index.js'

const table = process.argv[2]
assert.match(table, /^rt005_test_[a-f0-9]{32}$/)

const { Pool } = createRequire(
  new URL('../../../services/auctions/package.json', import.meta.url),
)('pg')
const { connect } = createRequire(
  new URL('../../../packages/messaging/package.json', import.meta.url),
)('amqplib')
const auctions = new Pool({
  connectionString: process.env.AUCTIONS_DATABASE_URL,
})
const dealsUrl = new URL(process.env.AUCTIONS_DATABASE_URL)
dealsUrl.username = 'deals_app'
dealsUrl.pathname = '/deals'
const deals = new Pool({ connectionString: dealsUrl.href })
const publisherConnection = await connect(
  'amqp://auctions:local-rabbit-auctions@rabbitmq/auction',
)
const consumerConnection = await connect(
  'amqp://deals:local-rabbit-deals@rabbitmq/auction',
)
const publishChannel = await publisherConnection.createConfirmChannel()
const queue = 'auction.orders'
const consumer = table
const outbox = createOutbox(auctions, 'auctions')
const publish = createRabbitPublisher(publishChannel)
// В той же базе планировщик сохраняет реальные победы других тестов.
// Выбираем только свои строки, в RabbitMQ проверяем штатный маршрут.
const testExchange = rabbitExchanges.orders + '.' + table
const publishOrder = (send) =>
  outbox.publishNext(
    (message) => send({ ...message, exchange: rabbitExchanges.orders }),
    [testExchange],
  )
const delayedEvent = event()
const createdTable = 'deals.' + table
let shouldFail = true
const inbox = createInbox(deals, 'deals', {
  consumer,
  accepts: ({ type }) => type === rabbitEventTypes.lotWon,
  async apply(client, envelope) {
    await client.query(`INSERT INTO ${createdTable} (id) VALUES ($1)`, [
      envelope.id,
    ])

    if (envelope.id === delayedEvent.id && shouldFail) {
      throw new Error('test handler failure')
    }
  },
})

function event(type = rabbitEventTypes.lotWon) {
  return {
    id: randomUUID(),
    type,
    version: 1,
    occurredAt: new Date().toISOString(),
    payload: { testRun: table },
  }
}

function enqueue(envelope) {
  return withTransaction(auctions, (client) =>
    outbox.enqueue(client, { exchange: testExchange, envelope }),
  )
}

async function makeOutboxReady(id) {
  await auctions.query(
    'UPDATE auctions.message_outbox SET available_at = clock_timestamp() WHERE id = $1',
    [id],
  )
}

async function get(channel) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const message = await channel.get(queue)

    if (message) {
      return message
    }

    await delay(50)
  }

  assert.fail('Message did not arrive')
}

async function effectCount(id) {
  const { rowCount } = await deals.query(
    `SELECT 1 FROM ${createdTable} WHERE id = $1`,
    [id],
  )

  return rowCount
}

async function publishOnce(envelope) {
  await enqueue(envelope)
  assert.deepEqual(await publishOrder(publish), {
    kind: 'published',
    id: envelope.id,
  })
}

try {
  const rolledBack = event()
  await assert.rejects(
    withTransaction(auctions, async (client) => {
      await outbox.enqueue(client, {
        exchange: testExchange,
        envelope: rolledBack,
      })
      throw new Error('test rollback')
    }),
    /test rollback/,
  )
  assert.equal((await publishOrder(publish)).kind, 'idle')

  const leased = event()
  await enqueue(leased)
  const leaseStarted = Promise.withResolvers()
  const releaseStaleWorker = Promise.withResolvers()
  const staleWorker = publishOrder(async () => {
    leaseStarted.resolve()
    await releaseStaleWorker.promise
  })

  try {
    await Promise.race([leaseStarted.promise, staleWorker])
    assert.equal((await publishOrder(publish)).kind, 'idle')
    await auctions.query(
      "UPDATE auctions.message_outbox SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1",
      [leased.id],
    )
    assert.deepEqual(await publishOrder(publish), {
      kind: 'published',
      id: leased.id,
    })
  } finally {
    releaseStaleWorker.resolve()
    assert.deepEqual(await staleWorker, { kind: 'leaseLost', id: leased.id })
  }

  let channel = await consumerConnection.createChannel()
  const afterLeased = await get(channel)
  assert.equal(afterLeased.properties.messageId, leased.id)
  assert.equal(
    await handleRabbitDelivery(channel, afterLeased, inbox),
    'processed',
  )

  const won = event()
  await enqueue(won)
  const lostConfirm = await publishOrder(async (message) => {
    // Брокер получил событие, но relay не смог сохранить успешный результат публикации.
    await publish(message)
    throw new PublishError('confirm_timeout')
  })
  assert.deepEqual(lostConfirm, { kind: 'retryScheduled', id: won.id })
  assert.equal((await publishOrder(publish)).kind, 'idle')
  await makeOutboxReady(won.id)
  assert.deepEqual(await publishOrder(publish), {
    kind: 'published',
    id: won.id,
  })

  const original = await get(channel)
  assert.equal(original.properties.messageId, won.id)
  assert.equal(await inbox.receive(won), 'processed')
  await channel.close()

  channel = await consumerConnection.createChannel()
  const replayed = await get(channel)
  assert.equal(replayed.properties.messageId, won.id)
  assert.equal(
    await handleRabbitDelivery(channel, replayed, inbox),
    'duplicate',
  )
  const duplicate = await get(channel)
  assert.equal(duplicate.properties.messageId, won.id)
  assert.equal(
    await handleRabbitDelivery(channel, duplicate, inbox),
    'duplicate',
  )
  assert.equal(await effectCount(won.id), 1)

  const lostBrokerMessage = event()
  await publishOnce(lostBrokerMessage)
  const discarded = await get(channel)
  assert.equal(discarded.properties.messageId, lostBrokerMessage.id)
  channel.ack(discarded)
  assert.equal(await effectCount(lostBrokerMessage.id), 0)
  assert.equal(await outbox.replay(lostBrokerMessage.id), true)
  assert.equal((await publishOrder(publish)).id, lostBrokerMessage.id)
  const recovered = await get(channel)
  assert.equal(recovered.properties.messageId, lostBrokerMessage.id)
  assert.equal(
    await handleRabbitDelivery(channel, recovered, inbox),
    'processed',
  )

  await publishOnce(delayedEvent)
  assert.equal(
    await handleRabbitDelivery(channel, await get(channel), inbox),
    'retryScheduled',
  )
  assert.equal(await effectCount(delayedEvent.id), 0)
  assert.equal(await inbox.retryNext(), 'idle')

  for (let attempt = 2; attempt <= 6; attempt++) {
    await deals.query(
      'UPDATE deals.message_inbox SET available_at = clock_timestamp() WHERE consumer = $1 AND id = $2',
      [consumer, delayedEvent.id],
    )
    assert.equal(
      await inbox.retryNext(),
      attempt < 6 ? 'retryScheduled' : 'quarantined',
    )
  }

  assert.equal(await effectCount(delayedEvent.id), 0)
  assert.equal(await inbox.retryNext(), 'idle')
  shouldFail = false
  assert.equal(await inbox.replay(delayedEvent.id), true)
  assert.equal(await inbox.retryNext(), 'processed')
  assert.equal(await effectCount(delayedEvent.id), 1)

  const malformedId = randomUUID()
  publishChannel.publish(
    rabbitExchanges.orders,
    rabbitEventTypes.lotWon,
    Buffer.from('not json'),
    {
      persistent: true,
      mandatory: true,
      messageId: malformedId,
      contentType: 'application/json',
    },
  )
  await publishChannel.waitForConfirms()
  assert.equal(
    await handleRabbitDelivery(channel, await get(channel), inbox),
    'invalidEnvelope',
  )

  const invalidJsonb = { ...event(), payload: { title: 'before\u0000after' } }
  publishChannel.publish(
    rabbitExchanges.orders,
    rabbitEventTypes.lotWon,
    Buffer.from(JSON.stringify(invalidJsonb)),
    {
      persistent: true,
      mandatory: true,
      messageId: invalidJsonb.id,
      contentType: 'application/json',
    },
  )
  await publishChannel.waitForConfirms()
  assert.equal(
    await handleRabbitDelivery(channel, await get(channel), inbox),
    'invalidEnvelope',
  )
  assert.equal(await effectCount(invalidJsonb.id), 0)

  const badRoute = event('unbound.route')
  await enqueue(badRoute)
  assert.deepEqual(await publishOrder(publish), {
    kind: 'retryScheduled',
    id: badRoute.id,
  })
  const {
    rows: [failure],
  } = await auctions.query(
    'SELECT published_at, last_error FROM auctions.message_outbox WHERE id = $1',
    [badRoute.id],
  )
  assert.deepEqual(failure, { published_at: null, last_error: 'unroutable' })
} finally {
  await Promise.all([
    consumerConnection.close(),
    publisherConnection.close(),
    auctions.end(),
    deals.end(),
  ])
}
