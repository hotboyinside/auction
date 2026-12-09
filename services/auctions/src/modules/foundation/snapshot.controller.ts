import { apiErrorCodes } from '@auction/api-client/error-codes'
import type {
  FastifyReply,
  FastifyRequest,
  RawRequestDefaultExpression,
  RawServerDefault,
  RouteGenericInterface,
} from 'fastify'
import type { AuctionSnapshot } from '@auction/api-client'
import { auctionEventNames } from '@auction/api-client/sse-events'
import { HttpProblem } from '@auction/http'
import type { JsonSchemaToTsProvider } from '@auction/http'
import type { SnapshotRepository } from './snapshot.repository.js'
import { readSnapshot } from './snapshot.service.js'
import type { snapshotParams } from './snapshot.schemas.js'
import { createSnapshotStreams } from './snapshot.streams.js'
import type { SnapshotUpdates } from './snapshot.updates.js'

export type SnapshotDependencies = {
  repository: SnapshotRepository
  snapshotUpdates: Pick<SnapshotUpdates, 'subscribe'>
}

type SnapshotRequest = Pick<
  FastifyRequest<
    RouteGenericInterface,
    RawServerDefault,
    RawRequestDefaultExpression<RawServerDefault>,
    { params: typeof snapshotParams },
    JsonSchemaToTsProvider
  >,
  'params'
>

function streamUnavailable() {
  return new HttpProblem(
    503,
    apiErrorCodes.serviceUnavailable,
    'Auction stream is temporarily unavailable',
  )
}

export function createSnapshotController({
  repository,
  snapshotUpdates,
}: SnapshotDependencies) {
  const streams = createSnapshotStreams(loadSnapshot, snapshotUpdates)

  async function loadSnapshot(auctionId: string) {
    let snapshot: AuctionSnapshot | undefined

    try {
      snapshot = await readSnapshot(repository, auctionId)
    } catch (cause) {
      throw new HttpProblem(
        503,
        apiErrorCodes.serviceUnavailable,
        'Auction snapshot is temporarily unavailable',
        { cause },
      )
    }

    if (!snapshot) {
      throw new HttpProblem(404, apiErrorCodes.notFound, 'Auction not found')
    }

    return snapshot
  }

  function getSnapshot({ params }: SnapshotRequest) {
    return loadSnapshot(params.auctionId.toLowerCase())
  }

  async function streamSnapshot(
    { params }: SnapshotRequest,
    reply: FastifyReply,
  ) {
    const id = params.auctionId.toLowerCase()
    const response = reply.raw
    let opened = false
    let interrupted = false

    function send(snapshot: AuctionSnapshot) {
      if (!opened || response.destroyed) {
        return
      }

      const frame =
        'id: ' +
        id +
        ':' +
        snapshot.auctionVersion +
        '\nevent: ' +
        auctionEventNames.snapshot +
        '\ndata: ' +
        JSON.stringify(snapshot) +
        '\n\n'

      if (!response.write(frame)) {
        response.destroy()
      }
    }

    const subscription = streams.subscribe(id, {
      send,
      close() {
        interrupted = true

        if (opened) {
          response.destroy()
        }
      },
    })

    if (!subscription) {
      throw streamUnavailable()
    }

    const { initial, unsubscribe } = subscription
    response.once('close', unsubscribe)

    try {
      const snapshot = await initial

      if (response.destroyed) {
        return
      }

      if (interrupted) {
        throw streamUnavailable()
      }

      reply.hijack()
      response.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
      })

      opened = true
      send(snapshot)
    } finally {
      if (!opened) {
        response.off('close', unsubscribe)
        unsubscribe()
      }
    }
  }

  return { getSnapshot, streamSnapshot }
}
