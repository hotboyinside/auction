const apiBasePath = '/api/v1'

export type ApiPath = `${typeof apiBasePath}/${string}`

function auctionPath(auctionId: string): ApiPath {
  return `${apiBasePath}/auctions/${encodeURIComponent(auctionId)}`
}

export const apiRoutes = {
  auctions: {
    snapshot: (auctionId: string): ApiPath =>
      `${auctionPath(auctionId)}/snapshot`,
    stream: (auctionId: string): ApiPath => `${auctionPath(auctionId)}/stream`,
  },
} as const
