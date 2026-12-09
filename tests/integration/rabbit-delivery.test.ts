import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

test(
  'outbox and inbox survive confirm loss, redelivery and handler rollback with RabbitMQ',
  { skip: process.env.AUCTION_TEST_RABBITMQ !== '1', timeout: 110_000 },
  async () => {
    const table = 'rt005_test_' + randomUUID().replaceAll('-', '')
    const compose = (...args: string[]) =>
      execFileSync('docker', ['compose', ...args], {
        encoding: 'utf8',
        timeout: 35_000,
      })

    const ownerSql = (database: 'auctions' | 'deals', sql: string) =>
      execFileSync(
        'docker',
        [
          'compose',
          'exec',
          '-T',
          'postgres',
          'sh',
          '-ec',
          'PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" psql -w -X -h 127.0.0.1 -v ON_ERROR_STOP=1 -d "$1" -U "${1}_owner" -v table="$2"',
          'psql',
          database,
          table,
        ],
        { input: sql, stdio: 'pipe', timeout: 10_000 },
      )

    function quarantinedCount() {
      const queues = JSON.parse(
        compose(
          'exec',
          '-T',
          'rabbitmq',
          'rabbitmqctl',
          '-q',
          'list_queues',
          '-p',
          'auction',
          'name',
          'messages',
          '--formatter',
          'json',
        ),
      ) as Array<{ name: string; messages: number }>

      return (
        queues.find(({ name }) => name === 'auction.orders.quarantine')
          ?.messages ?? 0
      )
    }

    const before = quarantinedCount()
    const expected = before + 2

    try {
      ownerSql(
        'deals',
        `CREATE TABLE deals.:"table" (id uuid PRIMARY KEY);
         GRANT SELECT, INSERT ON deals.:"table" TO deals_app;`,
      )
      compose(
        'exec',
        '-T',
        'auctions',
        'node',
        'tests/integration/fixtures/rabbit-delivery.mjs',
        table,
      )
      let count = before

      for (let attempt = 0; attempt < 8 && count < expected; attempt++) {
        count = quarantinedCount()

        if (count < expected) {
          await delay(100)
        }
      }

      assert.equal(count, expected)
    } finally {
      ownerSql(
        'auctions',
        "DELETE FROM auctions.message_outbox WHERE envelope->'payload'->>'testRun' = :'table';",
      )
      ownerSql(
        'deals',
        'DELETE FROM deals.message_inbox WHERE consumer = :\'table\'; DROP TABLE IF EXISTS deals.:"table";',
      )
    }
  },
)
