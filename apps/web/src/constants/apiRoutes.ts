const apiBasePath = '/api/v1'

export type ApiPath = `${typeof apiBasePath}/${string}`

function auctionPath(auctionId: string): ApiPath {
  return `${apiBasePath}/auctions/${encodeURIComponent(auctionId)}`
}

export const apiRoutes = {
  auth: {
    emailChallenges: `${apiBasePath}/auth/email-challenges`,
    session: `${apiBasePath}/me/session`,
  },
  auctions: {
    snapshot: (auctionId: string): ApiPath =>
      `${auctionPath(auctionId)}/snapshot`,
    stream: (auctionId: string): ApiPath => `${auctionPath(auctionId)}/stream`,
  },
} as const

export const internalApiRoutes = {
  guestContext: '/internal/auth/guest-context',
} as const
