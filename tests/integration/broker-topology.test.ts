import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

const shouldRun = process.env.AUCTION_TEST_RABBITMQ === '1'

test(
  'RabbitMQ preserves messages, isolates service roles, and routes rejected messages',
  { skip: !shouldRun, timeout: 180_000 },
  async (context) => {
    const project = 'auction-broker-test-' + randomUUID()
    const compose = (...args: string[]) =>
      execFileSync('docker', ['compose', '-p', project, ...args], {
        encoding: 'utf8',
        timeout: 75_000,
      })

    context.after(() => compose('--profile', 'rabbitmq', 'down', '--volumes'))

    const start = () => compose('up', '-d', '--wait', 'rabbitmq')
    const probe = (phase: string) => {
      compose(
        'cp',
        'infra/rabbitmq/topology-smoke.escript',
        'rabbitmq:/tmp/topology-smoke.escript',
      )
      compose(
        'exec',
        '-T',
        'rabbitmq',
        'env',
        'ERL_LIBS=/opt/rabbitmq/plugins',
        'escript',
        '/tmp/topology-smoke.escript',
        phase,
      )
    }

    start()
    const users = JSON.parse(
      compose(
        'exec',
        '-T',
        'rabbitmq',
        'rabbitmqctl',
        '-q',
        'list_users',
        '--formatter',
        'json',
      ),
    ) as Array<{ user: string }>

    assert.deepEqual(users.map(({ user }) => user).sort(), [
      'auctions',
      'deals',
      'mail-worker',
    ])
    probe('publish')
    compose('up', '-d', '--wait', '--force-recreate', 'rabbitmq')
    probe('verify')

    const listQueues = () =>
      JSON.parse(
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
          'durable',
          'messages',
          '--formatter',
          'json',
        ),
      ) as Array<{ name: string; durable: boolean; messages: number }>

    const isQuarantined = (queues: ReturnType<typeof listQueues>) =>
      queues.some(
        ({ name, messages }) =>
          name === 'auction.email.otp.quarantine' && messages === 1,
      )

    let queues = listQueues()

    for (let attempt = 0; attempt < 4 && !isQuarantined(queues); attempt++) {
      await delay(250)
      queues = listQueues()
    }

    assert.equal(queues.length, 10)
    assert.ok(queues.every(({ durable }) => durable))
    assert.ok(isQuarantined(queues))
  },
)
