import { createHttpApp } from '@auction/http'
import type { HttpAppOptions } from '@auction/http'

export function buildApp(options?: HttpAppOptions) {
  return createHttpApp('deals', options)
}
