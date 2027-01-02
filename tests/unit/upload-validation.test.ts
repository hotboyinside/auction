import assert from 'node:assert/strict'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import test from 'node:test'
import type { TestContext } from 'node:test'
import { uploadTiming } from '../../services/auctions/src/constants/uploads.js'
import { createUploadConcurrency } from '../../services/auctions/src/modules/uploads/uploads.concurrency.js'
import {
  inspectListingPhoto,
  readUploadForm,
} from '../../services/auctions/src/modules/uploads/uploads.multipart.js'

async function uploadPath(context: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'auction-test-upload-'))
  context.after(() => rm(directory, { force: true, recursive: true }))

  return join(directory, 'content')
}

const boundary = 'upload-test-boundary'
const contentType = 'multipart/form-data; boundary=' + boundary
const multipartPrefix = [
  '--' + boundary,
  'Content-Disposition: form-data; name="purpose"',
  '',
  'listing_photo',
  '--' + boundary,
  'Content-Disposition: form-data; name="file"; filename="test.png"',
  'Content-Type: image/png',
  '',
  '',
].join('\r\n')

const incompleteBody = multipartPrefix + 'image bytes'

test('multipart accepts 5 MiB of file data and rejects one byte more', async (context) => {
  const fiveMiB = 5 * 1024 * 1024
  const prefix = Buffer.from(multipartPrefix)
  const suffix = Buffer.from('\r\n--' + boundary + '--\r\n')
  const body = (size: number) =>
    Readable.from([prefix, Buffer.alloc(size), suffix])

  const path = await uploadPath(context)

  assert.equal(
    await readUploadForm(body(fiveMiB), contentType, path),
    'listing_photo',
  )
  assert.equal((await stat(path)).size, fiveMiB)
  await assert.rejects(
    readUploadForm(body(fiveMiB + 1), contentType, await uploadPath(context)),
    { statusCode: 422, code: 'UPLOAD_TOO_LARGE' },
  )
})

test('a multipart body missing the closing delimiter returns an invalid request', async (context) => {
  const path = await uploadPath(context)
  await assert.rejects(
    readUploadForm(
      Readable.from([Buffer.from(incompleteBody)]),
      contentType,
      path,
    ),
    {
      statusCode: 400,
      code: 'INVALID_REQUEST',
    },
  )
})

test('receiving an incomplete body is bounded by the upload timeout', async (context) => {
  const path = await uploadPath(context)
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const stream = new PassThrough()
  context.after(() => stream.destroy())
  const result = assert.rejects(readUploadForm(stream, contentType, path), {
    statusCode: 408,
    code: 'UPLOAD_TIMEOUT',
  })

  stream.write(incompleteBody)
  context.mock.timers.tick(uploadTiming.receiveTimeoutMs)

  await result
})

test('a two-frame APNG is rejected even when the PNG decoder reports one page', async (context) => {
  const path = await uploadPath(context)
  // 1 × 1 APNG with a red frame and a green frame.
  const animatedPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAABAAAAAQAAAAAAAAAAAAEAAgAAVGxhaAAAAA1JREFUeJxj+M/A8B8ABQAB/4mZPR0AAAAaZmNUTAAAAAEAAAABAAAAAQAAAAAAAAAAAAEAAgAAzx+LvAAAABFmZEFUAAAAAnicY2D4z/AfAAQBAf9i5+mcAAAAAElFTkSuQmCC',
    'base64',
  )

  await writeFile(path, animatedPng)
  await assert.rejects(inspectListingPhoto(path), {
    statusCode: 422,
    code: 'UPLOAD_INVALID_IMAGE',
  })
})

test('upload slots cap parallel work per seller and per replica and free capacity on release', () => {
  const gate = createUploadConcurrency()
  const owned = [gate.tryAcquire('seller-a'), gate.tryAcquire('seller-a')]
  assert.ok(owned.every(Boolean))
  assert.equal(gate.tryAcquire('seller-a'), undefined)

  const others = [gate.tryAcquire('seller-b'), gate.tryAcquire('seller-c')]
  assert.ok(others.every(Boolean))
  assert.equal(gate.tryAcquire('seller-d'), undefined)

  owned[0]!()
  const newSeller = gate.tryAcquire('seller-d')
  assert.ok(newSeller)
  assert.equal(gate.tryAcquire('seller-a'), undefined)

  newSeller()
  owned[1]!()
  assert.ok(gate.tryAcquire('seller-a'))
  assert.ok(gate.tryAcquire('seller-a'))
  assert.equal(gate.tryAcquire('seller-a'), undefined)
})
