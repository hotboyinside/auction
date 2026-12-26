import type { FastifyRequest } from 'fastify'
import type { createCatalogService } from './catalog.service.js'
import type { CatalogQuery, PageQuery } from './catalog.schemas.js'

type AuctionParams = { auctionId: string }

export function createCatalogController(
  service: ReturnType<typeof createCatalogService>,
) {
  return {
    categories(request: FastifyRequest<{ Querystring: PageQuery }>) {
      return service.categories(request.query)
    },
    listAuctions(request: FastifyRequest<{ Querystring: CatalogQuery }>) {
      return service.listAuctions(request.query)
    },
    getAuction(request: FastifyRequest<{ Params: AuctionParams }>) {
      return service.getAuction(request.params.auctionId)
    },
    listLots(
      request: FastifyRequest<{
        Params: AuctionParams
        Querystring: PageQuery
      }>,
    ) {
      return service.listLots(
        request.params.auctionId.toLowerCase(),
        request.query,
      )
    },
    getLot(request: FastifyRequest<{ Params: { lotId: string } }>) {
      return service.getLot(request.params.lotId)
    },
  }
}
