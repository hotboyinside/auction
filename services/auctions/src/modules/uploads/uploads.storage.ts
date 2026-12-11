import { createReadStream } from 'node:fs'
import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import { uploadTiming } from '../../constants/uploads.js'
import type { Upload } from './uploads.repository.js'

export type UploadsStorageConfig = {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
}

function objectKey(upload: Upload) {
  return 'listing-photos/' + upload.id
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
          Key: objectKey(upload),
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

  return {
    hasStoredObject,

    async write(upload: Upload, path: string) {
      const body = createReadStream(path)

      try {
        await client.send(
          new PutObjectCommand({
            Bucket: config.bucket,
            Key: objectKey(upload),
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
