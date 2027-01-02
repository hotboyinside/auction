import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { finished, pipeline } from 'node:stream/promises'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import { Busboy } from '@fastify/busboy'
import sharp from 'sharp'
import { uploadLimits, uploadTiming } from '../../constants/uploads.js'
import type { UploadInput } from './uploads.repository.js'

const contentTypes = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
} as const

function invalidForm() {
  return new HttpProblem(
    400,
    apiErrorCodes.invalidRequest,
    'Exactly one file and one upload purpose are required',
  )
}

function uploadTooLarge() {
  return new HttpProblem(
    422,
    apiErrorCodes.uploadTooLarge,
    'The upload exceeds the size limit',
  )
}

function createFormParser(contentType: string) {
  try {
    return new Busboy({
      headers: { 'content-type': contentType },
      limits: {
        fileSize: uploadLimits.fileBytes,
        fieldSize: uploadLimits.fieldBytes,
        fieldNameSize: uploadLimits.fieldBytes,
        files: uploadLimits.files,
        fields: uploadLimits.fields,
        parts: uploadLimits.files + uploadLimits.fields,
      },
    })
  } catch {
    throw invalidForm()
  }
}

export async function readUploadForm(
  source: unknown,
  contentType: string | undefined,
  destination: string,
) {
  if (!(source instanceof Readable) || !contentType) {
    throw invalidForm()
  }

  const parser = createFormParser(contentType)
  const controller = new AbortController()
  const { signal } = controller
  let purpose: string | undefined
  let fileWrite: Promise<void> | undefined

  const abortForm = () => controller.abort(invalidForm())
  const abortOnDisconnect = () => {
    if (!source.readableEnded) {
      abortForm()
    }
  }

  source.once('close', abortOnDisconnect)
  source.once('error', abortForm)
  parser.on('error', abortForm)
  parser.on('partsLimit', abortForm)
  parser.on('filesLimit', abortForm)
  parser.on('fieldsLimit', abortForm)
  parser.on('field', (name, value, isNameTruncated, isValueTruncated) => {
    if (name !== 'purpose' || isNameTruncated || isValueTruncated) {
      abortForm()

      return
    }

    purpose = value
  })
  parser.on('file', (name, file) => {
    if (name !== 'file' || signal.aborted) {
      file.on('error', abortForm)
      file.resume()
      abortForm()

      return
    }

    file.once('limit', () => controller.abort(uploadTooLarge()))
    fileWrite = pipeline(
      file,
      createWriteStream(destination, { flags: 'wx', mode: 0o600 }),
      { signal },
    ).catch((error: unknown) => {
      const isIncompleteFile =
        error instanceof Error &&
        /unexpected end of multipart data|part terminated early/i.test(
          error.message,
        )

      controller.abort(isIncompleteFile ? invalidForm() : error)
    })
  })

  const timer = setTimeout(() => {
    controller.abort(
      new HttpProblem(
        408,
        apiErrorCodes.uploadTimeout,
        'The upload took too long to receive',
      ),
    )
  }, uploadTiming.receiveTimeoutMs)

  try {
    if (source.destroyed && !source.readableEnded) {
      throw invalidForm()
    }

    const parsed = finished(parser, { signal, cleanup: true }).catch(
      (error: unknown) => {
        controller.abort(error)
      },
    )

    source.pipe(parser)
    await parsed
    await fileWrite
    signal.throwIfAborted()

    if (
      !fileWrite ||
      (purpose !== 'listing_photo' && purpose !== 'claim_evidence')
    ) {
      throw invalidForm()
    }

    return purpose
  } finally {
    clearTimeout(timer)
    source.unpipe(parser)
    parser.destroy()
    source.removeListener('close', abortOnDisconnect)
    source.removeListener('error', abortForm)

    if (!source.readableEnded && !source.destroyed) {
      source.resume()
    }
  }
}

async function hasPngAnimation(path: string) {
  const image = await readFile(path)

  // PNG starts with an eight-byte signature. Each chunk has a length, type and CRC.
  for (let offset = 8; offset + 12 <= image.length;) {
    if (image.toString('ascii', offset + 4, offset + 8) === 'acTL') {
      return true
    }

    offset += image.readUInt32BE(offset) + 12
  }

  return false
}

export async function inspectListingPhoto(path: string): Promise<UploadInput> {
  const { size: byteSize } = await stat(path)

  if (byteSize > uploadLimits.fileBytes) {
    throw uploadTooLarge()
  }

  const image = sharp(path, {
    limitInputPixels: uploadLimits.pixels,
    failOn: 'warning',
  })

  const metadata = await image.metadata().catch(invalidImage)
  const format = metadata.format

  if (format !== 'jpeg' && format !== 'png' && format !== 'webp') {
    throw new HttpProblem(
      422,
      apiErrorCodes.uploadUnsupportedType,
      'The upload must be a JPEG, PNG or WebP image',
    )
  }

  if (
    (metadata.pages ?? 1) !== 1 ||
    (format === 'png' && (await hasPngAnimation(path)))
  ) {
    throw new HttpProblem(
      422,
      apiErrorCodes.uploadInvalidImage,
      'The image must have a single frame',
    )
  }

  await image.stats().catch(invalidImage)

  const hash = createHash('sha256')

  for await (const chunk of createReadStream(path)) {
    hash.update(chunk)
  }

  return {
    purpose: 'listing_photo',
    contentType: contentTypes[format],
    byteSize,
    digest: hash.digest('hex'),
  }
}

function invalidImage(error?: unknown): never {
  if (
    error instanceof Error &&
    error.message === 'Input file contains unsupported image format'
  ) {
    throw new HttpProblem(
      422,
      apiErrorCodes.uploadUnsupportedType,
      'The upload must be a JPEG, PNG or WebP image',
    )
  }

  throw new HttpProblem(
    422,
    apiErrorCodes.uploadInvalidImage,
    'The image is invalid or exceeds the pixel limit',
  )
}
