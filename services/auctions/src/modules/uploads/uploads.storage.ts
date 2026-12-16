import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import sharp from 'sharp'
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import { uploadLimits, uploadTiming } from '../../constants/uploads.js'
import type { Upload } from './uploads.repository.js'

export type UploadsStorageConfig = {
  endpoint: string
  region: string
  bucket: string
  publicBucket: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
}

function objectKey(id: string) {
  return 'listing-photos/' + id
}

function isStatus(error: unknown, status: number) {
  return (
    error instanceof S3ServiceException &&
    error.$metadata.httpStatusCode === status
  )
}

function isTemporary(error: unknown) {
  if (error instanceof S3ServiceException) {
    const status = error.$metadata.httpStatusCode

    return (
      status === 409 ||
      status === 429 ||
      (status !== undefined && status >= 500)
    )
  }

  return (
    error instanceof Error &&
    (['TimeoutError', 'AbortError'].includes(error.name) ||
      ('code' in error &&
        [
          'ECONNRESET',
          'ECONNREFUSED',
          'EPIPE',
          'ETIMEDOUT',
          'EAI_AGAIN',
          'ENOTFOUND',
        ].includes(String(error.code))))
  )
}

type PublicationFailureCode =
  | 'SOURCE_READ_FAILED'
  | 'SOURCE_VERIFICATION_FAILED'
  | 'WEBP_CONVERSION_FAILED'
  | 'PUBLIC_WRITE_FAILED'
  | 'PUBLIC_VERIFICATION_FAILED'

export class PhotoPublicationError extends Error {
  constructor(
    readonly failureCode: PublicationFailureCode,
    cause: unknown,
  ) {
    super(failureCode, { cause })
  }
}

async function publicationStep<T>(
  failureCode: PublicationFailureCode,
  run: () => Promise<T>,
) {
  try {
    return await run()
  } catch (error) {
    throw new PhotoPublicationError(failureCode, error)
  }
}

export function createUploadsStorage(config: UploadsStorageConfig) {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    forcePathStyle: config.forcePathStyle,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    maxAttempts: 1,
  })

  async function hasStoredObject(upload: Upload) {
    try {
      const response = await client.send(
        new HeadObjectCommand({
          Bucket: config.bucket,
          Key: objectKey(upload.id),
        }),
        { abortSignal: AbortSignal.timeout(uploadTiming.storageTimeoutMs) },
      )

      if (
        response.Metadata?.sha256 !== upload.digest ||
        response.ContentLength !== upload.byteSize ||
        response.ContentType !== upload.contentType
      ) {
        throw new HttpProblem(
          503,
          apiErrorCodes.serviceUnavailable,
          'The stored upload could not be verified',
        )
      }

      return true
    } catch (error) {
      if (isStatus(error, 404) || isTemporary(error)) {
        return false
      }

      throw unavailable(error)
    }
  }

  function unavailable(error: unknown) {
    return error instanceof HttpProblem
      ? error
      : new HttpProblem(
          503,
          apiErrorCodes.serviceUnavailable,
          'File storage is temporarily unavailable',
          { cause: error },
        )
  }

  async function readOriginal(id: string) {
    const source = await client.send(
      new GetObjectCommand({ Bucket: config.bucket, Key: objectKey(id) }),
      { abortSignal: AbortSignal.timeout(uploadTiming.storageTimeoutMs) },
    )

    if (
      !source.Body ||
      !source.ContentLength ||
      source.ContentLength > uploadLimits.fileBytes
    ) {
      if (source.Body instanceof Readable) {
        source.Body.destroy()
      }

      throw new Error('Invalid source photo size')
    }

    return source.Body.transformToByteArray()
  }

  return {
    hasStoredObject,

    async publishPhoto(id: string, publicKey: string, digest: string) {
      const original = await publicationStep('SOURCE_READ_FAILED', () =>
        readOriginal(id),
      )

      if (createHash('sha256').update(original).digest('hex') !== digest) {
        throw new PhotoPublicationError(
          'SOURCE_VERIFICATION_FAILED',
          new Error('Source photo digest mismatch'),
        )
      }

      // Применяем ориентацию до удаления EXIF, включая координаты съёмки.
      const photo = await publicationStep('WEBP_CONVERSION_FAILED', () =>
        sharp(original, { limitInputPixels: uploadLimits.pixels })
          .autoOrient()
          .webp()
          .toBuffer(),
      )

      const target = { Bucket: config.publicBucket, Key: publicKey }
      const sha256 = createHash('sha256').update(photo).digest('hex')

      try {
        await client.send(
          new PutObjectCommand({
            ...target,
            Body: photo,
            ContentType: 'image/webp',
            Metadata: { sha256 },
            IfNoneMatch: '*',
          }),
          { abortSignal: AbortSignal.timeout(uploadTiming.storageTimeoutMs) },
        )
      } catch (error) {
        if (!isStatus(error, 412)) {
          throw new PhotoPublicationError('PUBLIC_WRITE_FAILED', error)
        }

        // Запись могла пройти до перезапуска процесса или обрыва ответа S3.
        await publicationStep('PUBLIC_VERIFICATION_FAILED', async () => {
          const existing = await client.send(new HeadObjectCommand(target), {
            abortSignal: AbortSignal.timeout(uploadTiming.storageTimeoutMs),
          })

          if (
            existing.Metadata?.sha256 !== sha256 ||
            existing.ContentLength !== photo.length ||
            existing.ContentType !== 'image/webp'
          ) {
            throw new Error('Published photo does not match the reserved key')
          }
        })
      }
    },

    async readPhoto(id: string) {
      try {
        const response = await client.send(
          new GetObjectCommand({ Bucket: config.bucket, Key: objectKey(id) }),
          { abortSignal: AbortSignal.timeout(uploadTiming.storageTimeoutMs) },
        )

        const body = response.Body
        const contentType = response.ContentType

        if (!(body instanceof Readable)) {
          throw new Error('Photo storage returned an invalid response body')
        }

        if (
          contentType !== 'image/jpeg' &&
          contentType !== 'image/png' &&
          contentType !== 'image/webp'
        ) {
          body.destroy()
          throw new Error('Photo storage returned an invalid content type')
        }

        return { body, contentType }
      } catch (error) {
        throw unavailable(error)
      }
    },

    async write(upload: Upload, path: string) {
      const body = createReadStream(path)

      try {
        await client.send(
          new PutObjectCommand({
            Bucket: config.bucket,
            Key: objectKey(upload.id),
            Body: body,
            ContentLength: upload.byteSize,
            ContentType: upload.contentType,
            CacheControl: 'private, no-store',
            Metadata: { sha256: upload.digest },
            IfNoneMatch: '*',
          }),
          { abortSignal: AbortSignal.timeout(uploadTiming.storageTimeoutMs) },
        )

        return true
      } catch (error) {
        if (isStatus(error, 412) || isTemporary(error)) {
          return hasStoredObject(upload)
        }

        throw unavailable(error)
      } finally {
        body.destroy()
      }
    },

    close() {
      client.destroy()
    },
  }
}
