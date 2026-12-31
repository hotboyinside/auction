import { createHash } from 'node:crypto'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import { databaseTime, type createIdempotentCommands } from '@auction/postgres'
import type { PoolClient } from 'pg'
import { deliveryQuoteLifetimeMs } from '../../constants/timing.js'
import { createCommandRunner, type WriteContext } from '../../utils/commands.js'
import { validation } from '../../utils/input.js'
import { createPagination } from '../../utils/pagination.js'
import {
  type createDeliveryRepository,
  findOptions,
  findQuote,
  lockBidPickupPoint,
  lockSelection,
  markLocked,
  type QuoteRow,
} from './delivery.repository.js'
import type { DeliveryQuote } from './delivery.schemas.js'

type Pagination = { cursor?: string; limit: number }

type BidDelivery = {
  buyerId: string
  lotId: string
  deliveryQuoteId: string
}

function lotNotFound() {
  return new HttpProblem(404, apiErrorCodes.notFound, 'Lot not found')
}

function quoteView(row: QuoteRow): DeliveryQuote {
  return {
    id: row.id,
    lotId: row.lotId,
    pickupPoint: row.pickupPoint,
    priceMinor: row.priceMinor,
    estimatedDays: row.estimatedDays,
    status: row.lockedAt ? 'locked' : 'quoted',
    expiresAt: row.lockedAt ? null : row.expiresAt.toISOString(),
  }
}

async function findBidQuote(
  client: PoolClient,
  { buyerId, lotId, deliveryQuoteId }: BidDelivery,
): Promise<QuoteRow | null> {
  const locked = await findQuote(client, buyerId, lotId, null)

  if (locked) {
    return locked.id === deliveryQuoteId.toLowerCase() ? locked : null
  }

  // Отсеиваем просроченную котировку до ожидания ПВЗ. После блокировок
  // проверяем срок повторно по общему времени решения о ставке.
  const quote = await findQuote(client, buyerId, lotId, deliveryQuoteId, 'bid')

  if (!quote) {
    return null
  }

  const { pickupPoint } = quote

  if (!(await lockBidPickupPoint(client, pickupPoint))) {
    return null
  }

  // После ожидания справочника заново читаем адрес и условия в READ COMMITTED.
  const options = await findOptions(client, lotId, {
    pickupPointId: pickupPoint.id,
  })

  const current = options?.[0]

  // Обновившиеся условия покупатель должен подтвердить новой котировкой.
  if (
    !current ||
    current.priceMinor !== quote.priceMinor ||
    current.estimatedDays !== quote.estimatedDays ||
    current.point.cityId !== pickupPoint.cityId ||
    current.point.city !== pickupPoint.city ||
    current.point.address !== pickupPoint.address
  ) {
    return null
  }

  return quote
}

// Для новой заявки вызывается после блокировки аукциона и лота в той же
// транзакции READ COMMITTED. Время решения общее для доставки и торгов.
export async function prepareDeliveryForBid(
  client: PoolClient,
  input: BidDelivery,
) {
  await lockSelection(client, input.buyerId, input.lotId)
  const row = await findBidQuote(client, input)
  const decidedAt = await databaseTime(client)
  const isValid =
    row !== null &&
    (row.lockedAt !== null ||
      (row.createdAt <= decidedAt && decidedAt < row.expiresAt))

  const quote = isValid ? quoteView(row) : null

  return {
    decidedAt,
    quote,

    // Выбор становится окончательным только при принятии ставки.
    async lock(): Promise<DeliveryQuote | null> {
      if (!quote || quote.status === 'locked') {
        return quote
      }

      if (!(await markLocked(client, quote.id, decidedAt))) {
        return null
      }

      return { ...quote, status: 'locked', expiresAt: null }
    },
  }
}

export function createDeliveryService(
  repository: ReturnType<typeof createDeliveryRepository>,
  commands: ReturnType<typeof createIdempotentCommands>,
  secret: string,
) {
  const run = createCommandRunner(commands)
  const { page, decodeCursor } = createPagination(secret, 'delivery')

  return {
    async cities({ q, limit, cursor }: Pagination & { q?: string }) {
      const search = q?.trim().toLowerCase() ?? ''
      // Включаем в курсор отпечаток, чтобы и для 80 символов UTF-8 уложиться в лимит.
      const scope =
        'cities:' + createHash('sha256').update(search).digest('base64url')

      const rows = await repository.cities(
        search,
        decodeCursor<string>(scope, cursor),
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

    async options(
      lotId: string,
      { cityId, limit, cursor }: Pagination & { cityId: string },
    ) {
      const scope = 'options:' + lotId + ':' + cityId
      const rows = await repository.options(lotId, {
        cityId,
        afterId: decodeCursor<string>(scope, cursor),
        limit: limit + 1,
      })

      if (!rows) {
        throw lotNotFound()
      }

      return page(
        rows,
        limit,
        scope,
        (row) => row.point.id,
        (row) => row,
      )
    },

    async createQuote(
      context: WriteContext,
      lotId: string,
      pickupPointId: string,
    ) {
      const buyerId = context.actorId
      const result = await run(
        context,
        'create-delivery-quote',
        lotId,
        { pickupPointId },
        async (client) => {
          await lockSelection(client, buyerId, lotId)
          await context.authorize(client)
          const locked = await findQuote(client, buyerId, lotId, null)

          if (locked) {
            if (locked.pickupPoint.id !== pickupPointId) {
              throw new HttpProblem(
                409,
                apiErrorCodes.deliverySelectionLocked,
                'The pickup point is locked after the first accepted bid',
              )
            }

            return locked.id
          }

          const options = await findOptions(client, lotId, { pickupPointId })

          if (!options) {
            throw lotNotFound()
          }

          const option = options[0]

          if (!option) {
            validation('The pickup point is unavailable for this lot')
          }

          return repository.issue(
            client,
            buyerId,
            lotId,
            option,
            deliveryQuoteLifetimeMs,
          )
        },
      )

      const row = await repository.quote(buyerId, lotId, result.resultRef)

      if (!row) {
        throw new HttpProblem(
          404,
          apiErrorCodes.notFound,
          'Delivery quote not found',
        )
      }

      return {
        quote: quoteView(row),
        isCreated: result.kind === 'executed' && !row.lockedAt,
      }
    },
  }
}
