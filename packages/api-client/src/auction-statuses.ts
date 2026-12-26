export const auctionStatuses = {
  draft: 'draft',
  scheduled: 'scheduled',
  live: 'live',
  paused: 'paused',
  completed: 'completed',
  cancelled: 'cancelled',
} as const

export type AuctionStatus =
  (typeof auctionStatuses)[keyof typeof auctionStatuses]

export const activeAuctionStatuses = [
  auctionStatuses.scheduled,
  auctionStatuses.live,
  auctionStatuses.paused,
] as const

export const publicAuctionStatuses = [
  ...activeAuctionStatuses,
  auctionStatuses.completed,
  auctionStatuses.cancelled,
] as const

// Редактор видит факт публикации независимо от хода торгов.
export const auctionPublicationStatuses = {
  draft: auctionStatuses.draft,
  published: 'published',
} as const
