import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import { withTransaction } from '@auction/postgres'
import type { Pool, PoolClient } from 'pg'
import { lockLot } from '../../auctions/auctions.repository.js'
import { prepareDeliveryForBid } from '../../delivery/delivery.service.js'
import { toLotState } from '../snapshot/lot-state.js'
import type {
  BidRow,
  BidSubmission,
  createBidsRepository,
} from './bids.repository.js'
import { checkBidBeforeDelivery, decideBid } from './bids.rules.js'
import type { BidParams, BidResponse } from './bids.schemas.js'

function response(row: BidRow): BidResponse {
  const {
    bidRequestId,
    lotId,
    amountMinor,
    decidedAt,
    lotVersion,
    rejectionCode,
  } = row

  const decision = {
    id: bidRequestId,
    lotId,
    amountMinor,
    decidedAt: decidedAt.toISOString(),
    lotVersion,
  }

  return {
    decision: rejectionCode
      ? { ...decision, outcome: 'rejected', reason: rejectionCode }
      : { ...decision, outcome: 'accepted' },
    current: toLotState(row.state),
    serverNow: row.serverNow.toISOString(),
  }
}

function notFound() {
  return new HttpProblem(
    404,
    apiErrorCodes.notFound,
    'Lot or bid request not found',
  )
}

function replay(previous: BidRow, input: BidSubmission) {
  if (previous.buyerId !== input.buyerId) {
    throw notFound()
  }

  if (
    previous.lotId !== input.lotId ||
    previous.deliveryQuoteId !== input.deliveryQuoteId ||
    previous.amountMinor !== input.amountMinor
  ) {
    throw new HttpProblem(
      409,
      apiErrorCodes.bidRequestIdReused,
      'Bid request ID already used',
    )
  }

  return { isCreated: false, result: response(previous) }
}

export function createBidsService(
  pool: Pool,
  repository: ReturnType<typeof createBidsRepository>,
) {
  return {
    async get(buyerId: string, { lotId, bidRequestId }: BidParams) {
      const row = await repository.find(bidRequestId)

      if (!row || row.buyerId !== buyerId || row.lotId !== lotId) {
        throw new HttpProblem(
          404,
          apiErrorCodes.bidRequestNotFound,
          'Bid request not found',
        )
      }

      return response(row)
    },

    async submit(
      input: BidSubmission,
      authorize: (client: PoolClient) => Promise<void>,
    ) {
      // Решение неизменяемо. Для его чтения не нужно ждать блокировку аукциона.
      const savedDecision = await repository.find(input.bidRequestId)

      if (savedDecision) {
        return replay(savedDecision, input)
      }

      return withTransaction(
        pool,
        async (client) => {
          // Как и при снятии или закрытии, сначала блокируем аукцион и лот.
          const lot = await lockLot(client, input.lotId)
          await repository.lockRequest(client, input.bidRequestId)
          // За время ожидания конкурирующая транзакция могла сохранить этот UUID.
          const previous = await repository.find(input.bidRequestId, client)

          if (previous) {
            await authorize(client)

            return replay(previous, input)
          }

          const eligibility = await repository.eligibility(client, input)

          if (!lot || !eligibility) {
            throw notFound()
          }

          const access = {
            current: toLotState(eligibility.state),
            amountMinor: input.amountMinor,
            auctionStatus: lot.auctionStatus,
            isSeller: eligibility.isSeller,
            isBlocked: eligibility.isBlocked,
          }

          // Проверяем допуск и цену до ожидания ПВЗ под блокировкой аукциона.
          const initial = checkBidBeforeDelivery({
            ...access,
            decidedAt: eligibility.checkedAt,
          })

          const delivery =
            'reason' in initial
              ? undefined
              : await prepareDeliveryForBid(client, input)

          await authorize(client)

          // Для допустимой заявки дедлайн проверяем заново после ожидания доставки.
          const decidedAt = delivery?.decidedAt ?? eligibility.checkedAt
          const decision =
            'reason' in initial
              ? initial
              : decideBid({
                  ...access,
                  extensionWindowSeconds: eligibility.extensionWindowSeconds,
                  bidStepMinor: eligibility.state.bidStepMinor,
                  deliveryPriceMinor: delivery?.quote?.priceMinor,
                  decidedAt,
                })

          let lotVersion = lot.version
          let rejectionCode = 'reason' in decision ? decision.reason : null

          if ('endsAt' in decision) {
            if (await delivery?.lock()) {
              lotVersion = await repository.accept(
                client,
                input,
                decision.endsAt,
              )
            } else {
              rejectionCode = 'DELIVERY_QUOTE_INVALID'
            }
          }

          await repository.save(client, {
            ...input,
            decidedAt,
            lotVersion,
            rejectionCode,
          })
          const saved = await repository.find(input.bidRequestId, client)

          if (!saved) {
            throw new Error('Failed to read the saved bid decision')
          }

          return { isCreated: true, result: response(saved) }
        },
        { requiresReadCommitted: true },
      )
    },
  }
}
