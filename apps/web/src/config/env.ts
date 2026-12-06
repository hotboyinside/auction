import 'server-only'
import { readBoolean, readUrl } from '@auction/env'

export function readWebConfig() {
  const env = process.env
  const apiUrl = readUrl(env, 'AUCTION_API_ORIGIN', ['http:', 'https:'])
  const fixtureEnabled = readBoolean(env, 'AUCTION_FOUNDATION_FIXTURE')

  if (
    apiUrl &&
    (apiUrl.username ||
      apiUrl.password ||
      apiUrl.pathname !== '/' ||
      apiUrl.search ||
      apiUrl.hash)
  ) {
    throw new Error('AUCTION_API_ORIGIN must contain only an HTTP origin')
  }

  if (fixtureEnabled && !apiUrl) {
    throw new Error(
      'AUCTION_API_ORIGIN is required when AUCTION_FOUNDATION_FIXTURE is true',
    )
  }

  return { apiOrigin: apiUrl?.origin, fixtureEnabled }
}
