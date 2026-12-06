import { createHttpApp } from '@auction/http'
import type { HttpAppOptions } from '@auction/http'
import type { SnapshotDependencies } from './modules/foundation/snapshot.controller.js'
import { snapshotRoutes } from './routes/snapshot.routes.js'

type AuctionsAppOptions = HttpAppOptions & {
  foundation?: SnapshotDependencies
}

export function buildApp({ foundation, ...options }: AuctionsAppOptions = {}) {
  const app = createHttpApp('auctions', options)

  if (foundation) {
    app.register(snapshotRoutes, foundation)
  }

  return app
}
