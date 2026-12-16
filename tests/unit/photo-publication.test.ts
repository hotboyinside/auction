import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { buffer } from 'node:stream/consumers'
import test from 'node:test'
import { createHttpApp } from '../../packages/http/src/index.js'
import { readConfig } from '../../services/auctions/src/config.js'
import {
  createUploadsStorage,
  PhotoPublicationError,
} from '../../services/auctions/src/modules/uploads/uploads.storage.js'
import { photoPublisher } from '../../services/auctions/src/plugins/photo-publisher.js'

test('storage configuration keeps originals and public photos in different buckets', () => {
  const env = {
    AUCTIONS_DATABASE_URL: 'postgres://localhost/auctions',
    AUCTIONS_WEB_ORIGIN: 'http://localhost:8080',
    AUCTIONS_AUTH_SECRET: 's'.repeat(32),
    AUCTIONS_S3_ENDPOINT: 'http://localhost:8333',
    AUCTIONS_S3_ACCESS_KEY_ID: 'test',
    AUCTIONS_S3_SECRET_ACCESS_KEY: 'test',
    AUCTIONS_S3_PRIVATE_BUCKET: 'private',
  }

  assert.throws(() => readConfig(env), /AUCTIONS_S3_PUBLIC_BUCKET/)
  assert.throws(
    () => readConfig({ ...env, AUCTIONS_S3_PUBLIC_BUCKET: ' private ' }),
    /must differ/,
  )
  const config = readConfig({ ...env, AUCTIONS_S3_PUBLIC_BUCKET: 'public' })

  assert.equal(config.uploadsStorage?.publicBucket, 'public')
})

test('photo publication verifies the source, strips private bytes and reconciles a previous write', async (context) => {
  const source = Buffer.concat([
    await readFile(new URL('../../infra/storage/sample.png', import.meta.url)),
    Buffer.from('private-source-marker'),
  ])

  const digest = createHash('sha256').update(source).digest('hex')
  const broken = Buffer.from('not an image')
  const target = 'lot-photos/anonymous'
  const requests: string[] = []
  let stored: Buffer | undefined
  let storedDigest: string | undefined
  const server = createServer(async (req, res) => {
    const path = req.url?.split('?')[0]
    requests.push(req.method + ' ' + path)

    if (path === '/private/listing-photos/broken' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Length': broken.length }).end(broken)

      return
    }

    if (path === '/private/listing-photos/original' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Length': source.length }).end(source)

      return
    }

    if (path === '/public/' + target) {
      if (
        req.method === 'PUT' &&
        req.headers['if-none-match'] === '*' &&
        req.headers['content-type'] === 'image/webp'
      ) {
        const bytes = await buffer(req)

        if (stored) {
          res.writeHead(412).end()

          return
        }

        stored = bytes
        storedDigest = String(req.headers['x-amz-meta-sha256'])
        res.writeHead(200).end()

        return
      }

      if (req.method === 'HEAD' && stored && storedDigest) {
        res
          .writeHead(200, {
            'Content-Length': stored.length,
            'Content-Type': 'image/webp',
            'x-amz-meta-sha256': storedDigest,
          })
          .end()

        return
      }
    }

    res.writeHead(400).end()
  })

  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const storage = createUploadsStorage({
    endpoint: 'http://127.0.0.1:' + address.port,
    forcePathStyle: true,
    bucket: 'private',
    publicBucket: 'public',
    region: 'us-east-1',
    accessKeyId: 'test',
    secretAccessKey: 'test',
  })

  context.after(() => {
    storage.close()
    server.close()
  })

  await assert.rejects(storage.publishPhoto('original', target, 'bad'), {
    failureCode: 'SOURCE_VERIFICATION_FAILED',
    cause: new Error('Source photo digest mismatch'),
  })
  assert.deepEqual(requests, ['GET /private/listing-photos/original'])
  await storage.publishPhoto('original', target, digest)
  assert.ok(stored)
  assert.equal(stored.toString('ascii', 8, 12), 'WEBP')
  assert.equal(stored.includes('private-source-marker'), false)
  assert.equal(storedDigest, createHash('sha256').update(stored).digest('hex'))
  await storage.publishPhoto('original', target, digest)
  assert.equal(requests.at(-1), 'HEAD /public/' + target)
  storedDigest = 'wrong'
  await assert.rejects(storage.publishPhoto('original', target, digest), {
    failureCode: 'PUBLIC_VERIFICATION_FAILED',
    cause: new Error('Published photo does not match the reserved key'),
  })
  await assert.rejects(storage.publishPhoto('missing', target, digest), {
    failureCode: 'SOURCE_READ_FAILED',
  })
  await assert.rejects(
    storage.publishPhoto(
      'broken',
      target,
      createHash('sha256').update(broken).digest('hex'),
    ),
    { failureCode: 'WEBP_CONVERSION_FAILED' },
  )
  await assert.rejects(
    storage.publishPhoto('original', 'unavailable', digest),
    { failureCode: 'PUBLIC_WRITE_FAILED' },
  )
})

test(
  'publisher logs the failed step and upload ID without storage details',
  { timeout: 5000 },
  async (context) => {
    const photo = {
      uploadId: randomUUID(),
      publicKey: 'lot-photos/key',
      digest: 'private-digest',
    }

    for (const failureCode of [
      'PHOTO_CLAIM_FAILED',
      'WEBP_CONVERSION_FAILED',
      'PHOTO_MARK_PUBLISHED_FAILED',
    ]) {
      const warning = Promise.withResolvers<string>()
      const app = createHttpApp('auctions', {
        logger: {
          level: 'warn',
          stream: { write: (line: string) => warning.resolve(line) },
        },
      })

      context.after(() => app.close())
      const cause = new TypeError('private-bucket/original.png')
      let queries = 0
      app.decorate('postgresPool', {
        async query() {
          queries++

          if (failureCode === 'PHOTO_CLAIM_FAILED' || queries > 1) {
            throw cause
          }

          return { rows: [photo] }
        },
      })
      app.register(photoPublisher, {
        storage: {
          async publishPhoto() {
            if (failureCode === 'WEBP_CONVERSION_FAILED') {
              throw new PhotoPublicationError(failureCode, cause)
            }
          },
        },
      })
      await app.ready()
      const line = await warning.promise
      const log = JSON.parse(line)
      assert.equal(log.failureCode, failureCode)
      assert.equal(
        log.uploadId,
        failureCode === 'PHOTO_CLAIM_FAILED' ? undefined : photo.uploadId,
      )
      assert.equal(log.errorType, 'TypeError')
      assert.doesNotMatch(
        line,
        /original\.png|private-bucket|lot-photos|private-digest/,
      )
    }
  },
)
