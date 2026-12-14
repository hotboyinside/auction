import { apiErrorCodes } from '@auction/api-client/error-codes'
import {
  HttpProblem,
  requireActorRole,
  requireSessionActor,
} from '@auction/http'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { PoolClient } from 'pg'
import { createGuestContext } from '../auth/guest-context.js'
import type { createSessionService } from '../auth/session/session.service.js'
import type { createUploadsStorage } from '../uploads/uploads.storage.js'
import type {
  Listing,
  ListingCreateInput,
  ListingInput,
  ListingReviewInput,
  ListingStatus,
} from './listings.schemas.js'
import { listingETag, type createListingsService } from './listings.service.js'

type Params = { listingId: string }
type Headers = { 'idempotency-key': string; 'if-match'?: string }
type PageQuery = { limit?: string; cursor?: string }
type EditorQuery = PageQuery & { status?: ListingStatus; categoryId?: string }
type Scope = 'owner' | 'editor'

function sendListing(reply: FastifyReply, listing: Listing, status = 200) {
  return reply
    .code(status)
    .header('ETag', listingETag(listing.version))
    .send(listing)
}

export function createListingsController(
  sessions: ReturnType<typeof createSessionService>,
  service: ReturnType<typeof createListingsService>,
  config: {
    secret: string
    origin: string
    storage?: ReturnType<typeof createUploadsStorage>
  },
) {
  const guestContext = createGuestContext(config)

  async function getAudience(request: FastifyRequest, scope: Scope) {
    const session = requireSessionActor(
      await sessions.current(request.headers.cookie),
    )

    if (scope === 'editor') {
      requireActorRole(sessions.actor(session), 'editor')
    }

    return { actorId: session.userId, scope }
  }

  async function getWriteContext(
    request: FastifyRequest<{ Headers: Headers }>,
    role: 'editor' | 'seller',
  ) {
    async function authorize(client?: PoolClient) {
      const session = requireSessionActor(
        await sessions.current(request.headers.cookie, client),
      )

      const csrf = request.headers['x-csrf-token']

      requireActorRole(sessions.actor(session), role)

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

      return session.userId
    }

    return {
      actorId: await authorize(),
      key: request.headers['idempotency-key'],
      ifMatch: request.headers['if-match'],
      async authorize(client: PoolClient) {
        await authorize(client)
      },
    }
  }

  function detail(scope: Scope) {
    return async (
      request: FastifyRequest<{ Params: Params }>,
      reply: FastifyReply,
    ) => {
      const listing = await service.get(
        request.params.listingId,
        await getAudience(request, scope),
      )

      return sendListing(reply, listing)
    }
  }

  function photo(scope: Scope) {
    return async (
      request: FastifyRequest<{ Params: Params & { photoId: string } }>,
      reply: FastifyReply,
    ) => {
      const listing = await service.get(
        request.params.listingId,
        await getAudience(request, scope),
      )

      const photoId = request.params.photoId.toLowerCase()

      if (!listing.details.photoIds.includes(photoId)) {
        throw new HttpProblem(
          404,
          apiErrorCodes.notFound,
          'Listing photo not found',
        )
      }

      if (!config.storage) {
        throw new HttpProblem(
          503,
          apiErrorCodes.serviceUnavailable,
          'File storage is temporarily unavailable',
        )
      }

      const { contentType, body } = await config.storage.readPhoto(photoId)

      return reply
        .type(contentType)
        .header('X-Content-Type-Options', 'nosniff')
        .send(body)
    }
  }

  return {
    detail,
    photo,

    async categories(
      request: FastifyRequest<{ Querystring: PageQuery }>,
      reply: FastifyReply,
    ) {
      return reply.send(await service.categories(request.query))
    },

    async listOwn(
      request: FastifyRequest<{ Querystring: PageQuery }>,
      reply: FastifyReply,
    ) {
      return reply.send(
        await service.list(await getAudience(request, 'owner'), request.query),
      )
    },

    async listForReview(
      request: FastifyRequest<{ Querystring: EditorQuery }>,
      reply: FastifyReply,
    ) {
      return reply.send(
        await service.list(await getAudience(request, 'editor'), request.query),
      )
    },

    async create(
      request: FastifyRequest<{ Headers: Headers; Body: ListingCreateInput }>,
      reply: FastifyReply,
    ) {
      const result = await service.save(
        await getWriteContext(request, 'seller'),
        request.body,
        null,
      )

      return sendListing(reply, result.listing, result.status)
    },

    async replace(
      request: FastifyRequest<{
        Params: Params
        Headers: Headers
        Body: ListingInput
      }>,
      reply: FastifyReply,
    ) {
      const result = await service.save(
        await getWriteContext(request, 'seller'),
        request.body,
        request.params.listingId.toLowerCase(),
      )

      return sendListing(reply, result.listing, result.status)
    },

    async submit(
      request: FastifyRequest<{ Params: Params; Headers: Headers }>,
      reply: FastifyReply,
    ) {
      if (request.body !== undefined) {
        throw new HttpProblem(
          400,
          apiErrorCodes.invalidRequest,
          'The submission request must not contain a body',
        )
      }

      const result = await service.submit(
        await getWriteContext(request, 'seller'),
        request.params.listingId.toLowerCase(),
      )

      return reply.code(result.status).send(result.submission)
    },

    async review(
      request: FastifyRequest<{
        Params: Params
        Headers: Headers
        Body: ListingReviewInput
      }>,
      reply: FastifyReply,
    ) {
      const result = await service.review(
        await getWriteContext(request, 'editor'),
        request.params.listingId.toLowerCase(),
        request.body,
      )

      return reply.code(result.status).send(result.decision)
    },
  }
}
