export const lotStatuses = {
  scheduled: 'scheduled',
  open: 'open',
  suspended: 'suspended',
  sold: 'sold',
  unsold: 'unsold',
  cancelled: 'cancelled',
} as const

export type LotStatus = (typeof lotStatuses)[keyof typeof lotStatuses]

export const lotOutcomeStatuses = [
  lotStatuses.sold,
  lotStatuses.unsold,
  lotStatuses.cancelled,
] as const
