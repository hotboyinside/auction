import { randomUUID } from 'node:crypto'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { rabbitEventTypes, rabbitExchanges } from '@auction/event-contracts'
import { HttpProblem } from '@auction/http'
import type { createOutbox } from '@auction/messaging'
import type { createIdempotentCommands } from '@auction/postgres'
import type { PoolClient } from 'pg'
import { auctionOperations } from '../../constants/auction-operations.js'
import { withdrawalReasons } from '../../constants/auction-reasons.js'
import {
  activeAuctionStatuses,
  auctionPublicationStatuses,
} from '@auction/api-client/auction-statuses'
import { lotStatuses } from '@auction/api-client/lot-statuses'
import { defaultPageSize } from '../../constants/pagination.js'
import { createCommandRunner, type WriteContext } from '../../utils/commands.js'
import {
  validation,
  cleanText,
  validateListingAmounts,
} from '../../utils/input.js'
import { createPagination } from '../../utils/pagination.js'
import type {
  AuctionCursor,
  createAuctionsRepository,
} from './auctions.repository.js'
import type {
  AuctionDraft,
  AuctionDraftInput,
  Publication,
  AuctionQuery,
  Withdrawal,
  WithdrawalInput,
} from './auctions.schemas.js'

type Repository = ReturnType<typeof createAuctionsRepository>
type AuctionRow = NonNullable<Awaited<ReturnType<Repository['find']>>>

export function auctionETag(version: number) {
  return '"v' + version + '"'
}

export class AuctionConflict extends HttpProblem {
  constructor(
    readonly version: number,
    title: string,
    status: 409 | 412 = 409,
  ) {
    super(
      status,
      status === 412
        ? apiErrorCodes.resourceVersionConflict
        : apiErrorCodes.stateConflict,
      title,
    )
  }
}

function requireAuction(row: AuctionRow | undefined) {
  if (!row) {
    throw new HttpProblem(404, apiErrorCodes.notFound, 'Auction not found')
  }

  return row
}

function draftView(row: AuctionRow): AuctionDraft {
  // Порядок и проверенные версии хранятся отдельно, в том числе у старых черновиков.
  const { listingIds, ...details } = row.details
  const listings = listingIds.map((id) => {
    const version = row.listingVersions[id]

    if (version === undefined) {
      throw new Error('Missing listing version in auction draft')
    }

    return { id, version }
  })

  return {
    id: row.id,
    version: row.version,
    status: row.status,
    details: { ...details, listings },
    publicAuctionId: row.publicAuctionId,
  }
}

function normalizeDraft(input: AuctionDraftInput) {
  const startsAt = new Date(input.startsAt)
  const timeZone = cleanText(input.timeZone)

  if (
    !Number.isFinite(startsAt.getTime()) ||
    startsAt.getUTCFullYear() < 1 ||
    startsAt.getUTCFullYear() > 9999
  ) {
    validation('Invalid auction start time')
  }

  if (/^[+-]/.test(timeZone)) {
    validation('A named time zone is required')
  }

  try {
    new Intl.DateTimeFormat('en', { timeZone })
  } catch {
    validation('Invalid time zone')
  }

  if (input.rules.maximumDurationSeconds < input.rules.initialDurationSeconds) {
    validation('Maximum duration cannot be shorter than the initial duration')
  }

  const listingIds: string[] = []
  const versions: Record<string, number> = {}

  for (const listing of input.listings) {
    const id = listing.id.toLowerCase()

    if (versions[id] !== undefined) {
      validation('A listing may occur only once in an auction')
    }

    listingIds.push(id)
    versions[id] = listing.version
  }

  return {
    versions,
    details: {
      rules: input.rules,
      title: cleanText(input.title),
      description: cleanText(input.description),
      timeZone,
      startsAt: startsAt.toISOString(),
      listingIds,
    },
  }
}

export function createAuctionsService(
  repository: Repository,
  commands: ReturnType<typeof createIdempotentCommands>,
  outbox: Pick<ReturnType<typeof createOutbox>, 'enqueue'>,
  secret: string,
) {
  const run = createCommandRunner(commands)
  const { decodeCursor, page } = createPagination(secret, 'auction')

  async function get(id: string) {
    return draftView(requireAuction(await repository.find(id)))
  }

  async function lockDraft(
    client: PoolClient,
    id: string,
    ifMatch: string | undefined,
  ) {
    if (ifMatch === undefined) {
      throw new HttpProblem(
        428,
        apiErrorCodes.preconditionRequired,
        'An If-Match header is required',
      )
    }

    const row = requireAuction(await repository.find(id, client))

    if (ifMatch !== auctionETag(row.version)) {
      throw new AuctionConflict(
        row.version,
        'The auction version has changed',
        412,
      )
    }

    if (row.status !== auctionPublicationStatuses.draft) {
      throw new AuctionConflict(row.version, 'The auction is already published')
    }

    return row
  }

  async function checkPublication(client: PoolClient, draft: AuctionRow) {
    const { listingIds } = draft.details

    if (!listingIds.length) {
      validation('At least one listing is required to publish an auction')
    }

    const listings = await repository.lockListings(client, listingIds)

    if (
      listings.length !== listingIds.length ||
      listings.some(
        (listing) =>
          listing.status !== 'approved' ||
          listing.version !== draft.listingVersions[listing.id],
      )
    ) {
      throw new AuctionConflict(
        draft.version,
        'Review the current listing versions and update the draft',
      )
    }

    const sellerIds = new Set<string>()
    const cityIds = new Set<string>()

    for (const listing of listings) {
      validateListingAmounts(listing.details)
      sellerIds.add(listing.sellerId)
      cityIds.add(listing.details.shippingCityId)

      for (const destination of listing.details.destinations) {
        cityIds.add(destination.destinationCityId)
      }
    }

    if (!(await repository.lockSellers(client, [...sellerIds]))) {
      throw new AuctionConflict(
        draft.version,
        'An approved seller is required for every lot',
      )
    }

    if (!(await repository.lockCities(client, [...cityIds]))) {
      throw new AuctionConflict(draft.version, 'A shipping city is unavailable')
    }
  }

  return {
    get,
    async list(actorId: string, query: AuctionQuery) {
      const scope = JSON.stringify([actorId, query.status ?? null])
      const limit = Number(query.limit ?? defaultPageSize)
      const rows = await repository.list(
        query.status,
        decodeCursor<AuctionCursor>(scope, query.cursor),
        limit + 1,
      )

      return page(
        rows,
        limit,
        scope,
        (row) => ({ id: row.id, createdAt: row.createdAt.toISOString() }),
        draftView,
      )
    },

    async save(
      context: WriteContext,
      id: string | null,
      input: AuctionDraftInput,
    ) {
      const { details, versions } = normalizeDraft(input)
      const result = await run(
        context,
        id === null
          ? auctionOperations.createDraft
          : auctionOperations.replaceDraft,
        id,
        {
          details: input,
          ifMatch: id === null ? null : (context.ifMatch ?? null),
        },
        async (client) => {
          const draft =
            id === null
              ? undefined
              : await lockDraft(client, id, context.ifMatch)

          const listings = await repository.lockListings(
            client,
            details.listingIds,
          )

          await context.authorize(client)

          if (listings.some((row) => row.version !== versions[row.id])) {
            const message =
              'Review the changed listing terms before saving the auction'

            if (draft) {
              throw new AuctionConflict(draft.version, message)
            }

            throw new HttpProblem(409, apiErrorCodes.stateConflict, message)
          }

          if (
            listings.length !== details.listingIds.length ||
            listings.some((row) => row.status !== 'approved')
          ) {
            validation('Only approved listings can be selected')
          }

          const draftId = id ?? randomUUID()
          await repository.saveDraft(
            client,
            draftId,
            context.actorId,
            details,
            versions,
            id === null,
          )

          return draftId
        },
      )

      return {
        draft: await get(result.resultRef),
        isCreated: id === null && result.kind === 'executed',
      }
    },

    async publish(context: WriteContext, id: string) {
      const result = await run(
        context,
        auctionOperations.publish,
        id,
        { sellerTermsConfirmed: true, ifMatch: context.ifMatch ?? null },
        async (client) => {
          const draft = await lockDraft(client, id, context.ifMatch)
          await checkPublication(client, draft)
          await context.authorize(client)
          const publicationId = randomUUID()
          const publication = await repository.publish(
            client,
            id,
            context.actorId,
            publicationId,
            draft.details.listingIds,
          )

          if (!publication) {
            validation('The auction must start in the future')
          }

          for (const notification of publication.notifications) {
            await outbox.enqueue(client, {
              exchange: rabbitExchanges.emailNotifications,
              envelope: {
                id: notification.id,
                type: rabbitEventTypes.notificationSend,
                occurredAt: publication.publishedAt.toISOString(),
                version: 1,
                payload: {
                  source: 'auctions',
                  notificationId: notification.id,
                },
              },
            })
          }

          return publicationId
        },
      )

      const row = await repository.publication(result.resultRef)

      if (!row) {
        throw new Error('Missing publication record')
      }

      const publication: Publication = {
        id: row.id,
        auctionId: row.auctionId,
        publicUrl: '/auctions/' + row.auctionId,
        publishedAt: row.publishedAt.toISOString(),
      }

      return { publication, isCreated: result.kind === 'executed' }
    },

    async withdraw(
      context: WriteContext,
      lotId: string,
      input: WithdrawalInput,
    ) {
      const reason = cleanText(input.reason)
      const result = await run(
        context,
        auctionOperations.withdrawLot,
        lotId,
        input,
        async (client) => {
          const lot = await repository.lockLot(client, lotId)
          await context.authorize(client)

          if (!lot) {
            throw new HttpProblem(404, apiErrorCodes.notFound, 'Lot not found')
          }

          if (
            lot.status !== lotStatuses.scheduled ||
            !activeAuctionStatuses.some(
              (status) => status === lot.auctionStatus,
            ) ||
            lot.version !== input.expectedLotVersion
          ) {
            throw new HttpProblem(
              409,
              apiErrorCodes.stateConflict,
              'Only a current scheduled lot can be withdrawn',
            )
          }

          const withdrawalId = randomUUID()
          await repository.withdraw(
            client,
            withdrawalId,
            lotId,
            context.actorId,
            reason,
          )

          return withdrawalId
        },
      )

      const row = await repository.withdrawal(result.resultRef)

      if (!row) {
        throw new Error('Missing withdrawal record')
      }

      const recordedAt = row.recordedAt.toISOString()
      const withdrawal: Withdrawal = {
        id: row.id,
        lotId: row.lotId,
        recordedAt,
        current: {
          lotId: row.lotId,
          lotVersion: row.version,
          status: lotStatuses.cancelled,
          currentPriceMinor: null,
          nextBidMinor: null,
          endsAt: null,
          hardEndsAt: null,
          outcome: {
            status: lotStatuses.cancelled,
            finalizedAt: recordedAt,
            finalPriceMinor: null,
            publicReasonCode: row.publicReasonCode,
            publicReason: withdrawalReasons[row.publicReasonCode],
          },
        },
      }

      return { withdrawal, isCreated: result.kind === 'executed' }
    },
  }
}
