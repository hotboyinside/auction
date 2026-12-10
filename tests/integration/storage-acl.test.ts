import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

const isStorageEnabled = process.env.AUCTION_TEST_STORAGE === '1'
const publicOrigin =
  'http://127.0.0.1:' + (process.env.AUCTION_STORAGE_PORT ?? '8333')

const internalOrigin = 'http://storage:8333'

function aws(origin: string, ...args: string[]) {
  return execFileSync(
    'docker',
    [
      'compose',
      'run',
      '--rm',
      '--no-deps',
      '--entrypoint',
      'aws',
      'storage-init',
      '--profile',
      'auctions',
      '--endpoint-url',
      origin,
      ...args,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15_000 },
  ).trim()
}

function presign(key: string, seconds: number) {
  return aws(
    publicOrigin,
    's3',
    'presign',
    's3://auction-private/' + key,
    '--expires-in',
    String(seconds),
  )
}

async function assertDenied(url: string | URL, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(5_000),
  })

  assert.equal(response.status, 403)
  await response.body?.cancel()
}

test(
  'storage exposes only published objects and validates private download signatures',
  { skip: !isStorageEnabled, timeout: 45_000 },
  async () => {
    const fixture = await readFile(
      new URL('../../infra/storage/sample.txt', import.meta.url),
      'utf8',
    )

    for (const key of ['drafts/sample.txt', 'claims/sample.txt']) {
      await assertDenied(publicOrigin + '/auction-private/' + key)
      const signed = presign(key, 60)
      const response = await fetch(signed, {
        signal: AbortSignal.timeout(5_000),
      })

      assert.equal(response.status, 200)
      assert.equal(await response.text(), fixture)
    }

    const tampered = new URL(presign('claims/sample.txt', 60))
    tampered.searchParams.set('X-Amz-Signature', '0'.repeat(64))
    await assertDenied(tampered)
    const expired = presign('claims/sample.txt', 1)
    await delay(2_000)
    await assertDenied(expired)

    const image = await fetch(
      publicOrigin + '/auction-public/photos/sample.png',
      { signal: AbortSignal.timeout(5_000) },
    )

    assert.equal(image.status, 200)
    assert.equal(image.headers.get('content-type'), 'image/png')
    assert.deepEqual(
      Buffer.from(await image.arrayBuffer()),
      await readFile(
        new URL('../../infra/storage/sample.png', import.meta.url),
      ),
    )
    await assertDenied(publicOrigin + '/auction-public?list-type=2')
    await assertDenied(
      publicOrigin + '/auction-public/photos/unauthorized-' + randomUUID(),
      { method: 'PUT', body: 'fixture' },
    )
  },
)

test(
  'the application identity can write and read its objects without bucket administration',
  { skip: !isStorageEnabled, timeout: 45_000 },
  async () => {
    const key = 'drafts/test-' + randomUUID()
    const bucket = ['--bucket', 'auction-private']
    const object = [...bucket, '--key', key]
    aws(
      internalOrigin,
      's3api',
      'put-object',
      ...object,
      '--body',
      '/storage/sample.txt',
    )

    try {
      const response = await fetch(presign(key, 60), {
        signal: AbortSignal.timeout(5_000),
      })

      assert.equal(response.status, 200)
      assert.equal(
        await response.text(),
        await readFile(
          new URL('../../infra/storage/sample.txt', import.meta.url),
          'utf8',
        ),
      )
      assert.throws(
        () =>
          aws(
            internalOrigin,
            's3api',
            'put-bucket-policy',
            '--bucket',
            'auction-public',
            '--policy',
            'file:///storage/public-policy.json',
          ),
        /AccessDenied/,
      )
    } finally {
      aws(internalOrigin, 's3api', 'delete-object', ...object)
    }
  },
)
