import { randomUUID } from 'node:crypto'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import type {
  CommandOutcome,
  createIdempotentCommands,
} from '@auction/postgres'
import type { PoolClient } from 'pg'
import { equalCredentials, hmac } from '../auth/utils/credentials.js'
import type {
  ReviewInput,
  SellerCursor,
  SellerInput,
  SellerProfile,
  SellerRepository,
  SellerStatus,
} from './seller.repository.js'

type WriteContext = {
  actorId: string
  key: string
  ifMatch: string | undefined
  authorize: (client: PoolClient) => Promise<void>
}

const reviewStatuses = {
  approve: 'approved',
  request_changes: 'changes_requested',
  reject: 'rejected',
} as const

export function sellerETag(version: number) {
  return `"v${version}"`
}

function assertVersion(
  ifMatch: string | undefined,
  profile: SellerProfile | undefined,
) {
  if (profile && ifMatch === undefined) {
    throw new HttpProblem(
      428,
      apiErrorCodes.preconditionRequired,
      'An If-Match header is required',
    )
  }

  if (
    ifMatch !== undefined &&
    (!profile || ifMatch !== sellerETag(profile.version))
  ) {
    throw new HttpProblem(
      412,
      apiErrorCodes.resourceVersionConflict,
      'The seller profile version has changed',
    )
  }
}

function requireProfile(profile: SellerProfile | undefined) {
  if (!profile) {
    throw new HttpProblem(
      404,
      apiErrorCodes.notFound,
      'Seller profile not found',
    )
  }

  return profile
}

function invalidCursor(): never {
  throw new HttpProblem(
    400,
    apiErrorCodes.invalidRequest,
    'The cursor is invalid for this query',
  )
}

function assertKey(outcome: CommandOutcome) {
  if (outcome.kind === 'keyReused') {
    throw new HttpProblem(
      409,
      apiErrorCodes.idempotencyKeyReused,
      'This idempotency key was already used with different data',
    )
  }

  return outcome
}

export function createSellerService(
  repository: SellerRepository,
  commands: ReturnType<typeof createIdempotentCommands>,
  secret: string,
) {
  function signCursor(payload: string) {
    return hmac(secret, 'seller-profile-cursor:' + payload).toString(
      'base64url',
    )
  }

  function decodeCursor(
    value: string,
    actorId: string,
    status: SellerStatus | undefined,
  ): SellerCursor {
    const [payload, signature, extra] = value.split('.')

    if (
      !payload ||
      !signature ||
      extra !== undefined ||
      !equalCredentials(signature, signCursor(payload))
    ) {
      return invalidCursor()
    }

    // Only cursors issued by this service reach this point.
    const decoded: [string, SellerStatus | null, string, string] = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    )

    const [owner, filter, createdAt, id] = decoded

    if (owner !== actorId || filter !== (status ?? null)) {
      return invalidCursor()
    }

    return { createdAt, id }
  }

  return {
    async forOwner(actorId: string) {
      return requireProfile(await repository.findForOwner(actorId))
    },

    async forEditor(sellerId: string) {
      return requireProfile(await repository.findById(sellerId))
    },

    async list(
      actorId: string,
      query: { status?: SellerStatus; cursor?: string; limit?: string },
    ) {
      const cursor = query.cursor
        ? decodeCursor(query.cursor, actorId, query.status)
        : undefined

      const limit = query.limit === undefined ? 20 : Number(query.limit)
      const rows = await repository.list(query.status, cursor, limit + 1)
      const last = rows.length > limit ? rows[limit - 1] : undefined
      let nextCursor: string | null = null

      if (last) {
        const payload = Buffer.from(
          JSON.stringify([
            actorId,
            query.status ?? null,
            last.createdAt.toISOString(),
            last.id,
          ]),
        ).toString('base64url')

        nextCursor = payload + '.' + signCursor(payload)
      }

      return {
        data: rows.slice(0, limit),
        pagination: { nextCursor },
      }
    },

    async replace(context: WriteContext, input: SellerInput) {
      const displayName = input.displayName.trim()
      const phone = input.phone.trim()
      const shippingCityId = input.shippingCityId.toLowerCase()
      const normalized = { ...input, displayName, phone, shippingCityId }
      let written: { profile: SellerProfile; status: 200 | 201 } | undefined
      assertKey(
        await commands.run({
          ...context,
          operation: 'replace-seller-profile',
          targetId: null,
          body: normalized,
          legacyBody: input,
          async execute(client) {
            // Accounts exist before their profiles and serialize the first write too.
            await repository.lockAccount(context.actorId, client)
            await context.authorize(client)
            const profile = await repository.findForOwner(
              context.actorId,
              client,
            )

            assertVersion(context.ifMatch, profile)

            if (
              !displayName ||
              !phone ||
              displayName.includes('\0') ||
              phone.includes('\0') ||
              !(await repository.hasCity(shippingCityId, client))
            ) {
              throw new HttpProblem(
                422,
                apiErrorCodes.validationFailed,
                'A name, phone and known shipping city are required',
              )
            }

            if (!profile) {
              const created = await repository.insert(
                randomUUID(),
                context.actorId,
                normalized,
                client,
              )

              written = { profile: created, status: 201 }

              return created.id
            }

            const hasSameContact =
              profile.displayName === displayName && profile.phone === phone

            if (hasSameContact && profile.shippingCityId === shippingCityId) {
              written = { profile, status: 200 }

              return profile.id
            }

            if (hasSameContact && profile.status === 'approved') {
              const updated = await repository.changeDefaultCity(
                profile.id,
                shippingCityId,
                client,
              )

              written = { profile: updated, status: 200 }

              return updated.id
            }

            const updated = await repository.replace(
              profile.id,
              normalized,
              client,
            )

            if (profile.status === 'approved') {
              await repository.setApproval(context.actorId, false, client)
            }

            written = { profile: updated, status: 200 }

            return updated.id
          },
        }),
      )

      return (
        written ?? {
          profile: requireProfile(
            await repository.findForOwner(context.actorId),
          ),
          status: 200 as const,
        }
      )
    },

    async review(context: WriteContext, sellerId: string, input: ReviewInput) {
      const reason = input.reason?.trim()
      const normalized = reason === undefined ? input : { ...input, reason }
      const outcome = assertKey(
        await commands.run({
          ...context,
          operation: 'review-seller-profile',
          targetId: sellerId,
          body: normalized,
          legacyBody: input,
          async execute(client) {
            const ownerId = await repository.ownerId(sellerId, client)

            if (!ownerId) {
              throw new HttpProblem(
                404,
                apiErrorCodes.notFound,
                'Seller profile not found',
              )
            }

            await repository.lockAccount(ownerId, client)
            await context.authorize(client)
            const profile = requireProfile(
              await repository.findById(sellerId, client),
            )

            assertVersion(context.ifMatch, profile)

            if (profile.status !== 'pending_review') {
              throw new HttpProblem(
                409,
                apiErrorCodes.stateConflict,
                'The seller profile is not pending review',
              )
            }

            if (
              (input.decision !== 'approve' && !reason) ||
              (input.reason !== undefined && (!reason || reason.includes('\0')))
            ) {
              throw new HttpProblem(
                422,
                apiErrorCodes.validationFailed,
                'A non-blank review reason is required',
              )
            }

            const status = reviewStatuses[input.decision]
            const decision = await repository.insertDecision(
              randomUUID(),
              profile,
              context.actorId,
              normalized,
              client,
            )

            await repository.setReview(
              profile.id,
              status,
              reason ?? null,
              client,
            )
            await repository.setApproval(ownerId, status === 'approved', client)

            return decision.id
          },
        }),
      )

      const decision = await repository.findDecision(outcome.resultRef)

      if (!decision) {
        throw new Error('Stored seller decision is missing')
      }

      return { decision, status: outcome.kind === 'executed' ? 201 : 200 }
    },
  }
}
