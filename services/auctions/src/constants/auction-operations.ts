// Значения входят в первичный ключ idempotent_commands и нужны для повторов.
export const auctionOperations = {
  createDraft: 'create-auction-draft',
  replaceDraft: 'replace-auction-draft',
  publish: 'publish-auction',
  withdrawLot: 'withdraw-lot',
} as const
