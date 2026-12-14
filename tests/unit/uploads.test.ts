import assert from 'node:assert/strict'
import test from 'node:test'
import type {
  createUploadsRepository,
  Upload,
  UploadInput,
} from '../../services/auctions/src/modules/uploads/uploads.repository.js'
import { createUploadsService } from '../../services/auctions/src/modules/uploads/uploads.service.js'

test('upload status reconciles a stored object after a lost response and replay returns the same ID', async (context) => {
  const accountId = 'account'
  const input: UploadInput = {
    purpose: 'listing_photo',
    contentType: 'image/png',
    byteSize: 68,
    digest: 'digest',
  }

  const client = {} as Parameters<
    ReturnType<typeof createUploadsRepository>['reserve']
  >[0]

  let row: Upload | undefined
  let storedId: string | undefined
  let isVisibleInStorage = false
  const repository = {
    async reserve(
      _client: typeof client,
      id: string,
      owner: string,
      uploaded: UploadInput,
    ) {
      assert.equal(owner, accountId)
      row = {
        ...uploaded,
        id,
        status: 'processing',
        expiresAt: new Date('2026-12-11T00:00:00Z'),
        isExpired: false,
        isAttached: false,
      }
    },
    async find(owner: string, id: string) {
      assert.equal(owner, accountId)
      assert.equal(id, row?.id)

      return row
    },
    async markReady(owner: string, id: string) {
      assert.equal(owner, accountId)
      assert.equal(id, row?.id)
      assert.ok(row)
      row = { ...row, status: 'ready' }

      return row
    },
  }

  type Command = Parameters<
    Parameters<typeof createUploadsService>[1]['run']
  >[0]
  const commands = {
    async run(command: Command) {
      await command.authorize(client)

      if (storedId) {
        return { kind: 'replayed' as const, resultRef: storedId }
      }

      storedId = await command.execute(client)

      return { kind: 'executed' as const, resultRef: storedId }
    },
  }

  const storage = {
    write: context.mock.fn(async () => false),
    hasStoredObject: async () => isVisibleInStorage,
  }

  const service = createUploadsService(repository, commands, storage)
  const writeContext = {
    actorId: accountId,
    key: 'command',
    authorize: async () => {},
  }

  const first = await service.create(writeContext, input, 'image-on-disk')
  assert.equal(first.status, 202)
  assert.equal(first.upload.status, 'processing')
  assert.equal(
    (await service.status(accountId, first.upload.id)).status,
    'processing',
  )

  isVisibleInStorage = true
  const reconciled = await service.status(accountId, first.upload.id)
  assert.deepEqual(reconciled, { ...first.upload, status: 'ready' })
  assert.deepEqual(await service.create(writeContext, input, 'image-on-disk'), {
    status: 200,
    upload: reconciled,
  })
  assert.equal(storage.write.mock.callCount(), 1)
})
