import type { JsonSchemaToTsProvider } from '@auction/http'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import type { SnapshotDependencies } from '../modules/foundation/snapshot.controller.js'
import { getPostgresPool } from '../plugins/postgres.js'
import { createSnapshotRepository } from '../modules/foundation/snapshot.repository.js'
import { listenForSnapshotUpdates } from '../modules/foundation/snapshot.updates.js'
import { createSnapshotController } from '../modules/foundation/snapshot.controller.js'
import {
  snapshotParams,
  snapshotResponse,
  streamHeaders,
} from '../modules/foundation/snapshot.schemas.js'

async function disableCache(_request: FastifyRequest, reply: FastifyReply) {
  reply.header('Cache-Control', 'no-store')
}

type AuctionLiveRouteOptions =
  { connectionString: string } | SnapshotDependencies

export const auctionLiveRoutes: FastifyPluginAsync<
  AuctionLiveRouteOptions
> = async (app, options) => {
  let dependencies: SnapshotDependencies

  if ('connectionString' in options) {
    const repository = createSnapshotRepository(getPostgresPool(app))
    const snapshotUpdates = await listenForSnapshotUpdates(
      options.connectionString,
    )

    app.addHook('preClose', async () => snapshotUpdates.close())
    dependencies = { repository, snapshotUpdates }
  } else {
    dependencies = options
  }

  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const { getSnapshot, streamSnapshot } = createSnapshotController(dependencies)
  const path = '/api/v1/auctions/:auctionId'

  routes.route({
    method: 'GET',
    url: path + '/snapshot',
    onRequest: disableCache,
    schema: { params: snapshotParams, response: { 200: snapshotResponse } },
    handler: getSnapshot,
  })

  routes.route({
    method: 'GET',
    url: path + '/stream',
    onRequest: disableCache,
    schema: { params: snapshotParams, headers: streamHeaders },
    handler: streamSnapshot,
  })
}
