import { apiErrorCodes } from '@auction/api-client/error-codes'
import {
  isValidContactText,
  recipientNameField,
  recipientPhoneField,
} from '@auction/api-client/validation'
import {
  createPagination,
  HttpProblem,
  internalApiErrorCodes,
  requireActorRole,
  requireResourceOwner,
  type SessionActor,
} from '@auction/http'
import type { createIdempotentCommands } from '@auction/postgres'
import type {
  createOrdersRepository,
  OrderCursor,
  OrderRow,
} from './orders.repository.js'
import type {
  BuyerOrder,
  FulfillmentContact,
  ListQuery,
  LookupInput,
  Order,
  OrderView,
} from './orders.schemas.js'

const defaultPageSize = 20

export function orderETag(view: OrderView) {
  const version = 'v' + view.order.version

  if (view.view !== 'buyer') {
    return `"${version}-${view.view}"`
  }

  // Доступность изменения контакта меняется в payBy без записи в заказ.
  return view.actions.includes('set_fulfillment_contact')
    ? `"${version}"`
    : `"${version}-locked"`
}

export class OrderConflict extends HttpProblem {
  constructor(
    readonly etag: string,
    status: 409 | 412,
  ) {
    super(
      status,
      status === 412
        ? apiErrorCodes.resourceVersionConflict
        : apiErrorCodes.stateConflict,
      status === 412
        ? 'The order version has changed'
        : 'Recipient details cannot be changed in the current order state',
    )
  }
}

function notFound(): never {
  throw new HttpProblem(404, apiErrorCodes.notFound, 'Order not found')
}

function orderDetails(row: OrderRow): Order {
  return {
    id: row.id,
    lotId: row.lotId,
    auctionId: row.auctionId,
    version: row.version,
    status: row.status,
    paymentStatus: row.paymentStatus,
    currency: row.currency,
    lotPriceMinor: row.lotPriceMinor,
    deliveryMinor: row.deliveryMinor,
    totalMinor: row.totalMinor,
    finalizedAt: row.finalizedAt.toISOString(),
    payBy: row.payBy.toISOString(),
    paidAt: null,
    shipment: {
      status: 'waiting_payment',
      shipBy: null,
      carrierName: null,
      trackingNumber: null,
      deliveredAt: null,
    },
    claimWindowEndsAt: null,
    payoutStatus: 'not_due',
    refundStatus: 'none',
    openClaimId: null,
    fulfillmentHold: false,
  }
}

function buyerView(row: OrderRow): BuyerOrder {
  const canEdit =
    row.status === 'awaiting_payment' &&
    row.paymentStatus === 'unpaid' &&
    row.isBeforeDeadline

  return {
    view: 'buyer',
    order: orderDetails(row),
    deliveryPoint: row.deliveryPoint,
    fulfillmentContact: row.fulfillmentContact,
    lastPaymentAttemptId: null,
    actions: canEdit
      ? ['set_fulfillment_contact', 'contact_support']
      : ['contact_support'],
  }
}

function orderView(
  row: OrderRow,
  actor: SessionActor,
  perspective?: OrderView['view'],
): OrderView {
  if (
    perspective === 'buyer' ||
    (!perspective && actor.userId === row.buyerId)
  ) {
    requireActorRole(actor, 'buyer')
    requireResourceOwner(actor, row.buyerId)

    return buyerView(row)
  }

  if (
    perspective === 'seller' ||
    (!perspective && actor.userId === row.sellerAccountId)
  ) {
    // Повторная проверка профиля ограничивает новые заявки, но не чтение своих продаж.
    requireResourceOwner(actor, row.sellerAccountId)

    return {
      view: 'seller',
      order: orderDetails(row),
      proceeds: null,
      dispatch: null,
      claimNextStep: null,
      actions: ['contact_support'],
    }
  }

  if (perspective === 'editor' || actor.roles.includes('editor')) {
    requireActorRole(actor, 'editor')

    return {
      view: 'editor',
      order: orderDetails(row),
      buyerId: row.buyerId,
      sellerId: row.sellerId,
      lastPaymentAttemptId: null,
      activeMoneyOperationId: null,
      actions: ['contact_support'],
    }
  }

  return notFound()
}

function cleanContact({ recipientName, recipientPhone }: FulfillmentContact) {
  if (
    !isValidContactText(recipientName, recipientNameField) ||
    (recipientPhone != null &&
      !isValidContactText(recipientPhone, recipientPhoneField))
  ) {
    throw new HttpProblem(
      422,
      apiErrorCodes.validationFailed,
      'Invalid recipient details',
    )
  }

  return {
    recipientName: recipientName.trim(),
    recipientPhone: recipientPhone?.trim() ?? null,
  }
}

type ContactCommand = {
  authorize: () => Promise<SessionActor>
  orderId: string
  key: string
  ifMatch: string | undefined
  body: FulfillmentContact
}

export function createOrdersService(
  repository: ReturnType<typeof createOrdersRepository>,
  commands: ReturnType<typeof createIdempotentCommands>,
  cursorSecret: string,
) {
  const { decodeCursor, page } = createPagination(cursorSecret, 'order')

  return {
    async list(actor: SessionActor, query: ListQuery) {
      if (query.perspective === 'buyer') {
        requireActorRole(actor, 'buyer')
      }

      const scope = actor.userId + ':' + query.perspective
      const cursor = decodeCursor<OrderCursor>(scope, query.cursor)
      const limit = Number(query.limit ?? defaultPageSize)
      const rows = await repository.list(
        actor.userId,
        query.perspective,
        cursor,
        limit + 1,
      )

      // Первая продажа даёт доступ к истории. До неё пустой список доступен
      // только одобренному продавцу. Курсор подписан для этого аккаунта и роли.
      if (query.perspective === 'seller' && !cursor && rows.length === 0) {
        requireActorRole(actor, 'seller')
      }

      return page(
        rows,
        limit,
        scope,
        (row) => ({ finalizedAt: row.finalizedAt.toISOString(), id: row.id }),
        (row) => orderView(row, actor, query.perspective),
      )
    },

    async get(
      actor: SessionActor,
      orderId: string,
      perspective?: OrderView['view'],
    ) {
      if (perspective && perspective !== 'seller') {
        requireActorRole(actor, perspective)
      }

      const row = await repository.find(orderId)

      return orderView(row ?? notFound(), actor, perspective)
    },

    async lookup({ outcomeId, buyerId }: LookupInput) {
      const row = await repository.lookup(outcomeId, buyerId)

      if (!row) {
        throw new HttpProblem(
          404,
          internalApiErrorCodes.orderNotFound,
          'Order not found',
        )
      }

      return { orderId: row.orderId, payBy: row.payBy.toISOString() }
    },

    async setContact({
      authorize,
      orderId,
      key,
      ifMatch,
      body,
    }: ContactCommand) {
      const actor = await authorize()
      requireActorRole(actor, 'buyer')
      const targetId = orderId.toLowerCase()
      const result = await commands.run({
        actorId: actor.userId,
        operation: 'set-fulfillment-contact',
        targetId,
        key,
        body,
        async authorize(client) {
          const isLocked = await repository.lockBuyerOrder(
            client,
            targetId,
            actor.userId,
          )

          if (!isLocked) {
            return notFound()
          }

          // Повторно проверяем сессию и CSRF после ожидания обеих блокировок, в том числе при повторе.
          const current = await authorize()
          requireActorRole(current, 'buyer')
          requireResourceOwner(current, actor.userId)
        },
        async execute(client) {
          if (ifMatch === undefined) {
            throw new HttpProblem(
              428,
              apiErrorCodes.preconditionRequired,
              'An If-Match header is required',
            )
          }

          // PostgreSQL может вычислить время до ожидания блокировки.
          // Читаем доступные действия после блокировки и проверки сессии.
          const row = await repository.find(targetId, client)
          const locked = buyerView(row ?? notFound())
          const etag = orderETag(locked)

          if (ifMatch !== etag) {
            throw new OrderConflict(etag, 412)
          }

          if (!locked.actions.includes('set_fulfillment_contact')) {
            throw new OrderConflict(etag, 409)
          }

          const isUpdated = await repository.updateContact(
            client,
            targetId,
            cleanContact(body),
          )

          if (!isUpdated) {
            // Срок мог истечь между чтением заказа и UPDATE.
            const current = await repository.find(targetId, client)
            const latest = orderETag(buyerView(current ?? notFound()))

            throw new OrderConflict(latest, latest === etag ? 409 : 412)
          }

          return targetId
        },
      })

      if (result.kind === 'keyReused') {
        throw new HttpProblem(
          409,
          apiErrorCodes.idempotencyKeyReused,
          'This idempotency key was already used with different data',
        )
      }

      const row = await repository.find(targetId)
      requireResourceOwner(actor, row?.buyerId)

      return buyerView(row ?? notFound())
    },
  }
}
