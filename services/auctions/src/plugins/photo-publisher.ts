import { setTimeout as delay } from 'node:timers/promises'
import type { FastifyPluginAsync } from 'fastify'
import { photoPublicationTiming } from '../constants/uploads.js'
import { createPhotoPublicationRepository } from '../modules/uploads/photo-publication.repository.js'
import {
  PhotoPublicationError,
  type createUploadsStorage,
} from '../modules/uploads/uploads.storage.js'
import { getPostgresPool } from './postgres.js'

type Options = {
  storage: Pick<ReturnType<typeof createUploadsStorage>, 'publishPhoto'>
}

export const photoPublisher: FastifyPluginAsync<Options> = async (
  app,
  { storage },
) => {
  const repository = createPhotoPublicationRepository(getPostgresPool(app))
  const stop = new AbortController()
  let worker: Promise<void> | undefined

  async function publishPendingPhotos() {
    while (!stop.signal.aborted) {
      let uploadId: string | undefined
      let failureCode = 'PHOTO_CLAIM_FAILED'

      try {
        const photo = await repository.claim()

        if (photo) {
          uploadId = photo.uploadId
          failureCode = 'PHOTO_PUBLICATION_FAILED'
          await storage.publishPhoto(
            photo.uploadId,
            photo.publicKey,
            photo.digest,
          )
          failureCode = 'PHOTO_MARK_PUBLISHED_FAILED'
          await repository.markPublished(photo.publicKey)
          continue
        }
      } catch (error) {
        const cause =
          error instanceof PhotoPublicationError ? error.cause : error

        app.log.warn(
          {
            uploadId,
            failureCode:
              error instanceof PhotoPublicationError
                ? error.failureCode
                : failureCode,
            errorType:
              cause instanceof Error ? cause.constructor.name : 'unknown',
          },
          'Lot photo publication will be retried',
        )
      }

      await delay(photoPublicationTiming.idlePollMs, undefined, {
        signal: stop.signal,
      }).catch(() => undefined)
    }
  }

  app.addHook('onReady', async () => {
    worker = publishPendingPhotos()
  })

  app.addHook('preClose', async () => {
    stop.abort()
    await worker
  })
}
