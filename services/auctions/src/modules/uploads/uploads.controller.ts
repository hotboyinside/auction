import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import {
  HttpProblem,
  requireActorRole,
  requireSessionActor,
} from '@auction/http'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { PoolClient } from 'pg'
import {
  uploadTempDirectoryPrefix,
  uploadTiming,
} from '../../constants/uploads.js'
import { createGuestContext } from '../auth/guest-context.js'
import type { createSessionService } from '../auth/session/session.service.js'
import { createUploadConcurrency } from './uploads.concurrency.js'
import { inspectListingPhoto, readUploadForm } from './uploads.multipart.js'
import type { createUploadsService } from './uploads.service.js'

type CreateRequest = FastifyRequest<{ Headers: { 'idempotency-key': string } }>
type StatusRequest = FastifyRequest<{ Params: { uploadId: string } }>

export function createUploadsController(
  sessions: ReturnType<typeof createSessionService>,
  service: ReturnType<typeof createUploadsService>,
  config: { secret: string; origin: string },
) {
  const guestContext = createGuestContext(config)
  const concurrency = createUploadConcurrency()

  async function getWriteActor(request: CreateRequest, client?: PoolClient) {
    const session = requireSessionActor(
      await sessions.current(request.headers.cookie, client),
    )

    const csrf = request.headers['x-csrf-token']

    if (
      !guestContext.isAllowedOrigin(request.headers.origin) ||
      !sessions.hasValidCsrf(
        session,
        typeof csrf === 'string' ? csrf : undefined,
      )
    ) {
      throw new HttpProblem(
        403,
        apiErrorCodes.forbidden,
        'A valid origin and CSRF token are required',
      )
    }

    return sessions.actor(session)
  }

  return {
    async create(request: CreateRequest, reply: FastifyReply) {
      const actor = await getWriteActor(request)
      requireActorRole(actor, 'seller')
      const release = concurrency.tryAcquire(actor.userId)

      if (!release) {
        reply.header('Retry-After', uploadTiming.retryAfterSeconds)
        throw new HttpProblem(
          429,
          apiErrorCodes.rateLimited,
          'Too many uploads in progress',
        )
      }

      let directory: string | undefined

      try {
        directory = await mkdtemp(join(tmpdir(), uploadTempDirectoryPrefix))
        const path = join(directory, 'content')
        const purpose = await readUploadForm(
          request.body,
          request.headers['content-type'],
          path,
        )

        if (purpose === 'claim_evidence') {
          throw new HttpProblem(
            503,
            apiErrorCodes.serviceUnavailable,
            'Claim evidence uploads are unavailable',
          )
        }

        const input = await inspectListingPhoto(path)
        const result = await service.create(
          {
            actorId: actor.userId,
            key: request.headers['idempotency-key'],
            async authorize(client) {
              requireActorRole(await getWriteActor(request, client), 'seller')
            },
          },
          input,
          path,
        )

        if (result.status === 202) {
          reply.header('Retry-After', uploadTiming.retryAfterSeconds)
        }

        return reply.code(result.status).send(result.upload)
      } finally {
        if (directory) {
          await rm(directory, { recursive: true, force: true }).catch(() => {
            request.log.warn('Upload temporary files could not be removed')
          })
        }

        release()
      }
    },

    async status(request: StatusRequest, reply: FastifyReply) {
      const session = requireSessionActor(
        await sessions.current(request.headers.cookie),
      )

      return reply.send(
        await service.status(session.userId, request.params.uploadId),
      )
    },
  }
}
