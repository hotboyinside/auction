import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import {
  withdrawalReasonCodes,
  withdrawalReasons,
} from '../../constants/auction-reasons.js'
import { auctionStatuses } from '@auction/api-client/auction-statuses'
import { lotStatuses } from '@auction/api-client/lot-statuses'
import { defaultPageSize } from '../../constants/pagination.js'
import { createPagination } from '../../utils/pagination.js'
import type {
  AuctionCursor,
  createCatalogRepository,
} from './catalog.repository.js'
import type {
  Auction,
  AuctionSummary,
  CatalogQuery,
  Lot,
  LotSummary,
  PageQuery,
} from './catalog.schemas.js'

type Repository = ReturnType<typeof createCatalogRepository>

function auctionNotFound() {
  return new HttpProblem(404, apiErrorCodes.notFound, 'Auction not found')
}

function photoUrl(key: string) {
  return '/media/' + key
}

export function createCatalogService(repository: Repository, secret: string) {
  const { page, decodeCursor } = createPagination(secret, 'catalog')

  return {
    async categories(query: PageQuery) {
      const scope = 'categories'
      const limit = Number(query.limit ?? defaultPageSize)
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

    async listAuctions(query: CatalogQuery) {
      const limit = Number(query.limit ?? defaultPageSize)
      const scope = 'auctions:' + (query.status ?? 'all')
      const cursor = decodeCursor<AuctionCursor>(scope, query.cursor)
      const rows = await repository.listAuctions(
        query.status,
        cursor,
        limit + 1,
      )

      return page(
        rows,
        limit,
        scope,
        ({ startsAt, id }) => ({ startsAt, id }),
        (row): AuctionSummary => ({ ...row, publicUrl: '/auctions/' + row.id }),
      )
    },

    async getAuction(id: string): Promise<Auction> {
      const row = await repository.getAuction(id)

      if (!row) {
        throw auctionNotFound()
      }

      return {
        ...row,
        publicUrl: '/auctions/' + row.id,
        ...(row.status === auctionStatuses.cancelled
          ? {
              publicReasonCode: withdrawalReasonCodes.auction,
              publicReason: withdrawalReasons[withdrawalReasonCodes.auction],
            }
          : { publicReason: null }),
        resumeAt: null,
      }
    },

    async listLots(auctionId: string, query: PageQuery) {
      const limit = Number(query.limit ?? defaultPageSize)
      const scope = 'lots:' + auctionId
      const position = decodeCursor<number>(scope, query.cursor) ?? 0
      const rows = await repository.listLots(auctionId, position, limit + 1)

      if (!rows) {
        throw auctionNotFound()
      }

      return page(
        rows,
        limit,
        scope,
        (row) => row.position,
        ({ thumbnailKey, ...row }): LotSummary => ({
          ...row,
          publicUrl: '/lots/' + row.id,
          thumbnailUrl: thumbnailKey ? photoUrl(thumbnailKey) : null,
        }),
      )
    },

    async getLot(id: string): Promise<Lot> {
      const result = await repository.getLot(id)

      if (!result) {
        throw new HttpProblem(404, apiErrorCodes.notFound, 'Lot not found')
      }

      const {
        version,
        status,
        withdrawnAt,
        publicReasonCode,
        photoKeys,
        ...row
      } = result

      // До подключения торгов подтверждённый итог есть только у снятых лотов.
      if (
        status !== lotStatuses.scheduled &&
        !(status === lotStatuses.cancelled && withdrawnAt && publicReasonCode)
      ) {
        throw new HttpProblem(
          503,
          apiErrorCodes.serviceUnavailable,
          'The lot state is temporarily unavailable',
        )
      }

      return {
        ...row,
        publicUrl: '/lots/' + row.id,
        photoUrls: photoKeys.map(photoUrl),
        live: {
          lotId: row.id,
          lotVersion: version,
          status,
          currentPriceMinor: null,
          nextBidMinor: null,
          endsAt: null,
          hardEndsAt: null,
          outcome:
            withdrawnAt && publicReasonCode
              ? {
                  status: lotStatuses.cancelled,
                  finalizedAt: withdrawnAt.toISOString(),
                  finalPriceMinor: null,
                  publicReasonCode,
                  publicReason: withdrawalReasons[publicReasonCode],
                }
              : null,
        },
      }
    },
  }
}
