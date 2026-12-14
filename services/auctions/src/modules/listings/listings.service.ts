import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import type { createIdempotentCommands } from '@auction/postgres'
import type { PoolClient } from 'pg'
import { equalCredentials, hmac } from '../auth/utils/credentials.js'
import type {
  createListingsRepository,
  ListingCursor,
} from './listings.repository.js'
import type {
  Listing,
  ListingCreateInput,
  ListingInput,
  ListingReviewInput,
  ListingStatus,
} from './listings.schemas.js'

type Repository = ReturnType<typeof createListingsRepository>
type WriteContext = {
  actorId: string
  key: string
  ifMatch: string | undefined
  authorize: (client: PoolClient) => Promise<void>
}
type PageQuery = { limit?: string; cursor?: string }
type ListingFilters = { status?: ListingStatus; categoryId?: string }
type ListingAudience = { actorId: string; scope: 'owner' | 'editor' }

const reviewStatuses = {
  approve: 'approved',
  request_changes: 'changes_requested',
  reject: 'rejected',
} as const

export function listingETag(version: number) {
  return `"v${version}"`
}

function assertVersion(ifMatch: string | undefined, listing: Listing) {
  if (ifMatch === undefined) {
    throw new HttpProblem(
      428,
      apiErrorCodes.preconditionRequired,
      'An If-Match header is required',
    )
  }

  if (ifMatch !== listingETag(listing.version)) {
    throw new HttpProblem(
      412,
      apiErrorCodes.resourceVersionConflict,
      'The listing version has changed',
    )
  }
}

function hasSameDestinations(
  current: ListingInput['destinations'],
  next: ListingInput['destinations'],
) {
  if (current.length !== next.length) {
    return false
  }

  const byCity = new Map(
    current.map((route) => [route.destinationCityId, route]),
  )

  return next.every(({ destinationCityId, priceMinor, estimatedDays }) => {
    const route = byCity.get(destinationCityId)

    return (
      route?.priceMinor === priceMinor && route.estimatedDays === estimatedDays
    )
  })
}

function requiresNewSubmission(listing: Listing, input: ListingInput) {
  if (listing.status === 'draft' || listing.status === 'changes_requested') {
    return false
  }

  if (listing.status === 'submitted' || listing.status === 'approved') {
    const { shippingCityId, destinations, ...item } = listing.details
    const { shippingCityId: city, destinations: routes, ...replacement } = input
    const hasShippingChanges =
      shippingCityId !== city || !hasSameDestinations(destinations, routes)

    if (hasShippingChanges && isDeepStrictEqual(item, replacement)) {
      return true
    }
  }

  throw new HttpProblem(
    409,
    apiErrorCodes.stateConflict,
    'The listing is not open for these changes or submission',
  )
}

function validation(message: string): never {
  throw new HttpProblem(422, apiErrorCodes.validationFailed, message)
}

function validateAmounts(input: ListingInput) {
  const remaining = Number.MAX_SAFE_INTEGER - input.startPriceMinor

  if (input.bidStepMinor > remaining) {
    validation('Starting price plus bid step exceeds the safe integer range')
  }

  if (input.destinations.some(({ priceMinor }) => priceMinor > remaining)) {
    validation('Starting price plus delivery exceeds the safe integer range')
  }
}

function cleanText(value: string) {
  const cleaned = value.trim()

  if (!cleaned || /[\u0000\uD800-\uDFFF]/u.test(cleaned)) {
    return validation('Listing text must be non-empty and valid Unicode')
  }

  return cleaned
}

function normalize(input: ListingCreateInput): ListingCreateInput {
  const photoIds = input.photoIds.map((id) => id.toLowerCase())
  const destinations = input.destinations.map((destination) => ({
    ...destination,
    destinationCityId: destination.destinationCityId.toLowerCase(),
  }))

  if (new Set(photoIds).size !== photoIds.length) {
    return validation('Photo IDs must be unique')
  }

  if (
    new Set(destinations.map(({ destinationCityId }) => destinationCityId))
      .size !== destinations.length
  ) {
    return validation('Delivery destinations must be unique')
  }

  return {
    ...input,
    title: cleanText(input.title),
    description: cleanText(input.description),
    condition: cleanText(input.condition),
    provenance: cleanText(input.provenance),
    contents: cleanText(input.contents),
    categoryId: input.categoryId.toLowerCase(),
    ...(input.shippingCityId && {
      shippingCityId: input.shippingCityId.toLowerCase(),
    }),
    photoIds,
    destinations,
  }
}

function listingView(row: Awaited<ReturnType<Repository['find']>>) {
  if (!row) {
    throw new HttpProblem(404, apiErrorCodes.notFound, 'Listing not found')
  }

  return {
    id: row.id,
    sellerId: row.sellerId,
    status: row.status,
    version: row.version,
    details: row.details,
    reviewComment: row.reviewComment,
    assignedAuctionId: row.assignedAuctionId,
    publicLotId: row.publicLotId,
  }
}

export function createListingsService(
  repository: Repository,
  commands: ReturnType<typeof createIdempotentCommands>,
  secret: string,
) {
  function signCursor(payload: string) {
    return hmac(secret, 'listing-cursor:' + payload).toString('base64url')
  }

  function encodeCursor<T>(scope: string, value: T) {
    const payload = Buffer.from(JSON.stringify([scope, value])).toString(
      'base64url',
    )

    return payload + '.' + signCursor(payload)
  }

  function decodeCursor<T>(
    scope: string,
    value: string | undefined,
  ): T | undefined {
    if (value === undefined) {
      return
    }

    const [payload, signature, extra] = value.split('.')

    if (
      payload &&
      signature &&
      extra === undefined &&
      equalCredentials(signature, signCursor(payload))
    ) {
      // Only cursors issued by this service are decoded.
      const [cursorScope, cursor] = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as [string, T]

      if (cursorScope === scope) {
        return cursor
      }
    }

    throw new HttpProblem(
      400,
      apiErrorCodes.invalidRequest,
      'The cursor is invalid for this query',
    )
  }

  function page<Row, View, Cursor>(
    rows: Row[],
    limit: number,
    scope: string,
    cursorFor: (row: Row) => Cursor,
    toView: (row: Row) => View,
  ) {
    const last = rows.length > limit ? rows[limit - 1] : undefined

    return {
      data: rows.slice(0, limit).map(toView),
      pagination: {
        nextCursor: last ? encodeCursor(scope, cursorFor(last)) : null,
      },
    }
  }

  async function run(
    context: WriteContext,
    operation: string,
    targetId: string | null,
    body: Parameters<
      ReturnType<typeof createIdempotentCommands>['run']
    >[0]['body'],
    execute: (client: PoolClient) => Promise<string>,
  ) {
    const result = await commands.run({
      ...context,
      operation,
      targetId,
      body,
      execute,
    })

    if (result.kind === 'keyReused') {
      throw new HttpProblem(
        409,
        apiErrorCodes.idempotencyKeyReused,
        'This idempotency key was already used with different data',
      )
    }

    return result
  }

  async function validateTerms(
    client: PoolClient,
    details: ListingInput,
    categoryId = details.categoryId,
  ) {
    validateAmounts(details)

    if (!(await repository.hasCategory(client, categoryId))) {
      return validation('The listing category is unavailable')
    }

    const cityIds = new Set([
      details.shippingCityId,
      ...details.destinations.map(({ destinationCityId }) => destinationCityId),
    ])

    if (!(await repository.hasCities(client, [...cityIds]))) {
      return validation('A shipping city is unavailable')
    }
  }

  async function validateDetails(
    client: PoolClient,
    context: WriteContext,
    input: ListingCreateInput,
    listing?: Listing,
  ) {
    const sellerId =
      listing?.sellerId ?? (await repository.sellerId(context.actorId, client))

    const seller =
      sellerId && (await repository.lockApprovedSeller(client, sellerId))

    await context.authorize(client)

    if (!sellerId || !seller) {
      throw new HttpProblem(
        403,
        apiErrorCodes.forbidden,
        'An approved seller profile is required',
      )
    }

    if (listing) {
      assertVersion(context.ifMatch, listing)
    }

    const details = {
      ...input,
      shippingCityId: input.shippingCityId ?? seller.shippingCityId,
    }

    const shouldResubmit = listing
      ? requiresNewSubmission(listing, details)
      : false

    await validateTerms(client, details)

    if (
      !(await repository.hasPhotos(
        client,
        context.actorId,
        input.photoIds,
        listing?.id ?? null,
      ))
    ) {
      return validation('A listing photo is unavailable')
    }

    return { sellerId, details, shouldResubmit }
  }

  async function get(id: string, audience: ListingAudience) {
    return listingView(
      await repository.find(
        id,
        audience.scope === 'owner' ? audience.actorId : undefined,
      ),
    )
  }

  return {
    get,
    async list(audience: ListingAudience, query: PageQuery & ListingFilters) {
      const ownerId = audience.scope === 'owner' ? audience.actorId : undefined

      if (ownerId && !(await repository.sellerId(ownerId))) {
        throw new HttpProblem(
          403,
          apiErrorCodes.forbidden,
          'A seller profile is required',
        )
      }

      const categoryId = query.categoryId?.toLowerCase()
      const scope = JSON.stringify([
        audience.scope,
        audience.actorId,
        query.status ?? null,
        categoryId ?? null,
      ])

      const limit = Number(query.limit ?? 20)
      const rows = await repository.list(
        { ownerId, status: query.status, categoryId },
        decodeCursor<ListingCursor>(scope, query.cursor),
        limit + 1,
      )

      return page(
        rows,
        limit,
        scope,
        (row) => ({ id: row.id, createdAt: row.createdAt.toISOString() }),
        listingView,
      )
    },

    async categories(query: PageQuery) {
      const scope = 'categories'
      const limit = Number(query.limit ?? 20)
      const rows = await repository.categories(
        decodeCursor<string>(scope, query.cursor),
        limit + 1,
      )

      return page(
        rows,
        limit,
        scope,
        (row) => row.id,
        (row) => row,
      )
    },

    async save(
      context: WriteContext,
      input: ListingCreateInput,
      id: string | null,
    ) {
      const normalized = normalize(input)
      const result = await run(
        context,
        id === null ? 'create-listing' : 'replace-listing',
        id,
        {
          details: normalized,
          ifMatch: id === null ? null : (context.ifMatch ?? null),
        },
        async (client) => {
          const listing =
            id === null
              ? undefined
              : listingView(await repository.find(id, context.actorId, client))

          const { sellerId, details, shouldResubmit } = await validateDetails(
            client,
            context,
            normalized,
            listing,
          )

          if (listing && shouldResubmit) {
            await repository.createSubmission(client, randomUUID(), {
              ...listing,
              details,
            })

            return listing.id
          }

          const listingId = id ?? randomUUID()
          await repository.saveDetails(
            client,
            listingId,
            sellerId,
            details,
            id === null,
          )

          return listingId
        },
      )

      return {
        status:
          id === null && result.kind === 'executed'
            ? (201 as const)
            : (200 as const),
        listing: await get(result.resultRef, {
          actorId: context.actorId,
          scope: 'owner',
        }),
      }
    },

    async submit(context: WriteContext, id: string) {
      const result = await run(
        context,
        'submit-listing',
        id,
        { ifMatch: context.ifMatch ?? null },
        async (client) => {
          const listing = listingView(
            await repository.find(id, context.actorId, client),
          )

          await validateDetails(client, context, listing.details, listing)
          const submissionId = randomUUID()
          await repository.createSubmission(client, submissionId, listing)

          return submissionId
        },
      )

      const submission = await repository.submission(result.resultRef)

      return {
        status: result.kind === 'executed' ? (201 as const) : (200 as const),
        submission,
      }
    },

    async review(context: WriteContext, id: string, input: ListingReviewInput) {
      const reason =
        input.reason === undefined ? undefined : cleanText(input.reason)

      const categoryId = input.categoryId?.toLowerCase()

      if (input.decision !== 'approve' && (!reason || categoryId)) {
        return validation(
          'A reason is required and a category can only be changed on approval',
        )
      }

      const normalized = { decision: input.decision, reason, categoryId }
      const result = await run(
        context,
        'review-listing',
        id,
        {
          decision: input.decision,
          reason: reason ?? null,
          categoryId: categoryId ?? null,
          ifMatch: context.ifMatch ?? null,
        },
        async (client) => {
          const listing = listingView(
            await repository.find(id, undefined, client),
          )

          const seller =
            input.decision === 'approve'
              ? await repository.lockApprovedSeller(client, listing.sellerId)
              : undefined

          await context.authorize(client)
          assertVersion(context.ifMatch, listing)

          if (listing.status !== 'submitted') {
            throw new HttpProblem(
              409,
              apiErrorCodes.stateConflict,
              'Only a submitted listing can be reviewed',
            )
          }

          const approvedCategory = categoryId ?? listing.details.categoryId

          if (input.decision === 'approve') {
            if (!seller) {
              throw new HttpProblem(
                409,
                apiErrorCodes.stateConflict,
                'Approval requires an approved seller',
              )
            }

            await validateTerms(client, listing.details, approvedCategory)
          }

          const decisionId = randomUUID()
          await repository.recordDecision(
            client,
            decisionId,
            listing,
            context.actorId,
            normalized,
            reviewStatuses[input.decision],
            approvedCategory,
          )

          return decisionId
        },
      )

      const decision = await repository.decision(result.resultRef)

      return {
        status: result.kind === 'executed' ? (201 as const) : (200 as const),
        decision,
      }
    },
  }
}
