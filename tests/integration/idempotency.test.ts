import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

const scenarios = [
  { service: 'auctions', isolation: 'read committed', env: [] },
  { service: 'deals', isolation: 'read committed', env: [] },
  {
    service: 'deals',
    isolation: 'serializable',
    env: ['-e', 'PGOPTIONS=-c default_transaction_isolation=serializable'],
  },
] as const

for (const { service, isolation, env } of scenarios) {
  test(`${service} stores one command result atomically with pool isolation ${isolation}`, () => {
    const actor = 'back004-' + randomUUID()
    const table = 'back004_test_' + randomUUID().replaceAll('-', '')
    const ownerSql = (sql: string) =>
      execFileSync(
        'docker',
        [
          'compose',
          'exec',
          '-T',
          'postgres',
          'sh',
          '-ec',
          'PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" psql -w -X -h 127.0.0.1 -v ON_ERROR_STOP=1 -d "$1" -U "${1}_owner" -v actor="$2" -v table="$3"',
          'psql',
          service,
          actor,
          table,
        ],
        { input: sql, stdio: ['pipe', 'pipe', 'pipe'], timeout: 10_000 },
      )

    try {
      ownerSql(
        `CREATE TABLE ${service}.:"table" (id uuid PRIMARY KEY, version int NOT NULL);
         GRANT SELECT, INSERT, UPDATE ON ${service}.:"table" TO ${service}_app;`,
      )
      execFileSync(
        'docker',
        [
          'compose',
          'exec',
          '-T',
          ...env,
          service,
          'node',
          'tests/integration/fixtures/idempotency.mjs',
          service,
          actor,
          table,
          isolation,
        ],
        { stdio: 'pipe', timeout: 20_000 },
      )
    } finally {
      ownerSql(
        `DELETE FROM ${service}.idempotent_commands WHERE actor_id IN (:'actor', :'actor' || '-other');
         DROP TABLE IF EXISTS ${service}.:"table";`,
      )
    }
  })
}
