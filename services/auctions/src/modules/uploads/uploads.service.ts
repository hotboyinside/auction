import { randomUUID } from 'node:crypto'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import type { createIdempotentCommands } from '@auction/postgres'
import type { PoolClient } from 'pg'
import type {
  createUploadsRepository,
  Upload,
  UploadInput,
} from './uploads.repository.js'
import type { createUploadsStorage } from './uploads.storage.js'

function view(upload: Upload) {
  return {
    id: upload.id,
    status: upload.status,
    expiresAt: upload.expiresAt.toISOString(),
  }
}

function expired(): never {
  throw new HttpProblem(
    409,
    apiErrorCodes.stateConflict,
    'The upload has expired',
  )
}

export function createUploadsService(
  repository: ReturnType<typeof createUploadsRepository>,
  commands: ReturnType<typeof createIdempotentCommands>,
  storage: Pick<
    ReturnType<typeof createUploadsStorage>,
    'write' | 'hasStoredObject'
  >,
) {
  async function find(accountId: string, id: string) {
    const upload = await repository.find(accountId, id)

    if (!upload) {
      throw new HttpProblem(404, apiErrorCodes.notFound, 'Upload not found')
    }

    return upload
  }

  async function markReady(accountId: string, id: string) {
    return (await repository.markReady(accountId, id)) ?? find(accountId, id)
  }

  return {
    async create(
      context: {
        actorId: string
        key: string
        authorize: (client: PoolClient) => Promise<void>
      },
      input: UploadInput,
      path: string,
    ) {
      const command = await commands.run({
        ...context,
        operation: 'upload-listing-photo',
        targetId: null,
        body: input,
        async execute(client) {
          const id = randomUUID()
          await repository.reserve(client, id, context.actorId, input)

          return id
        },
      })

      if (command.kind === 'keyReused') {
        throw new HttpProblem(
          409,
          apiErrorCodes.idempotencyKeyReused,
          'This idempotency key was already used with a different file',
        )
      }

      let upload = await find(context.actorId, command.resultRef)

      if (upload.isExpired && !upload.isAttached) {
        return expired()
      }

      // Each retry targets the same object. S3 writes happen after committing the command.
      if (
        upload.status === 'processing' &&
        (await storage.write(upload, path))
      ) {
        upload = await markReady(context.actorId, upload.id)
      }

      if (upload.isExpired && !upload.isAttached) {
        return expired()
      }

      if (upload.status === 'processing') {
        return { status: 202 as const, upload: view(upload) }
      }

      return {
        status: command.kind === 'executed' ? (201 as const) : (200 as const),
        upload: view(upload),
      }
    },

    async status(accountId: string, id: string) {
      let upload = await find(accountId, id)

      if (
        !upload.isExpired &&
        upload.status === 'processing' &&
        (await storage.hasStoredObject(upload))
      ) {
        upload = await markReady(accountId, upload.id)
      }

      return {
        ...view(upload),
        status:
          upload.isExpired && !upload.isAttached
            ? ('rejected' as const)
            : upload.status,
      }
    },
  }
}
