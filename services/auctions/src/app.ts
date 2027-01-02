import { randomBytes } from 'node:crypto'
import { createHttpApp } from '@auction/http'
import type { HttpAppOptions } from '@auction/http'
import type { readConfig } from './config.js'
import { getPostgresPool, postgresPlugin } from './plugins/postgres.js'
import { emailChallengeRoutes } from './routes/email-challenge.routes.js'
import { bidsRoutes } from './routes/bids.routes.js'
import { participationRoutes } from './routes/participation.routes.js'
import { catalogRoutes } from './routes/catalog.routes.js'
import { deliveryRoutes } from './routes/delivery.routes.js'
import { auctionsRoutes } from './routes/auctions.routes.js'
import { auctionLiveRoutes } from './routes/auction-live.routes.js'
import { sessionRoutes } from './routes/session.routes.js'
import { otpDeliveryRoutes } from './routes/otp-delivery.routes.js'
import { outboxRelay } from './plugins/outbox-relay.js'
import { identityRoutes } from './routes/identity.routes.js'
import { sellerRoutes } from './routes/seller.routes.js'
import { uploadsRoutes } from './routes/uploads.routes.js'
import { listingsRoutes } from './routes/listings.routes.js'
import { createUploadsStorage } from './modules/uploads/uploads.storage.js'
import { photoPublisher } from './plugins/photo-publisher.js'
import { settlement } from './plugins/settlement.js'

type AuctionsAppOptions = HttpAppOptions &
  Partial<
    Pick<
      ReturnType<typeof readConfig>,
      | 'databaseUrl'
      | 'catalogCursorSecret'
      | 'fixtureEnabled'
      | 'emailChallenge'
      | 'messaging'
      | 'identity'
      | 'orderLookup'
      | 'uploadsStorage'
    >
  >

export function buildApp({
  databaseUrl,
  catalogCursorSecret,
  fixtureEnabled,
  emailChallenge,
  messaging,
  identity,
  orderLookup,
  uploadsStorage,
  ...options
}: AuctionsAppOptions = {}) {
  const app = createHttpApp('auctions', {
    isReady: async (): Promise<boolean> => {
      if (!databaseUrl) {
        return false
      }

      await getPostgresPool(app).query('SELECT 1')

      return true
    },
    ...options,
  })

  if (databaseUrl) {
    app.register(postgresPlugin, { connectionString: databaseUrl })
    // Вне production можно запускать отдельный экземпляр с временным ключом.
    const cursorSecret =
      catalogCursorSecret ?? randomBytes(32).toString('base64url')

    app.register(catalogRoutes, { secret: cursorSecret })
    app.register(deliveryRoutes, { cursorSecret, auth: emailChallenge })
    app.register(auctionLiveRoutes, {
      connectionString: databaseUrl,
      fixtureEnabled: fixtureEnabled ?? false,
    })
  }

  if (emailChallenge) {
    app.register(emailChallengeRoutes, emailChallenge)
    app.register(sessionRoutes, emailChallenge)
    app.register(auctionsRoutes, emailChallenge)
    app.register(bidsRoutes, emailChallenge)
    app.register(participationRoutes, { ...emailChallenge, orderLookup })
    app.register(settlement)
    app.register(sellerRoutes, emailChallenge)

    app.register(async (scope) => {
      const storage = uploadsStorage
        ? createUploadsStorage(uploadsStorage)
        : undefined

      if (storage) {
        scope.addHook('onClose', async () => storage.close())
        scope.register(uploadsRoutes, { ...emailChallenge, storage })
        scope.register(photoPublisher, { storage })
      }

      scope.register(listingsRoutes, {
        ...emailChallenge,
        storage,
      })
    })

    if (identity) {
      app.register(identityRoutes, { ...emailChallenge, ...identity })
    }

    if (messaging) {
      app.register(otpDeliveryRoutes, {
        secret: emailChallenge.secret,
        token: messaging.mailWorkerToken,
      })
      app.register(outboxRelay, { brokerUrl: messaging.brokerUrl })
    }
  }

  return app
}
