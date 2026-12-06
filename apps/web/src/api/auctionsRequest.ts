import 'server-only'
import { readWebConfig } from '../config/env'
import { createRequest } from './request'

export const auctionsRequest = createRequest((path) => {
  const { apiOrigin } = readWebConfig()

  if (!apiOrigin) {
    throw new Error('AUCTION_API_ORIGIN is required for server requests')
  }

  return new URL(path, apiOrigin)
})
