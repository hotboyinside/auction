const unavailableCodes = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ECONNABORTED',
  'ETIMEDOUT',
  'EPIPE',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EAI_AGAIN',
  'ENOTFOUND',
  '57P01',
  '57P02',
  '57P03',
  '53300',
])

// node-postgres reports these failures without a SQLSTATE or socket code.
const unavailableMessages = new Set([
  'Connection terminated unexpectedly',
  'Connection terminated due to connection timeout',
  'timeout exceeded when trying to connect',
  'Query read timeout',
])

export function isPostgresUnavailable(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }

  if ('code' in error && typeof error.code === 'string') {
    return (
      unavailableCodes.has(error.code) || /^08[0-9A-Z]{3}$/.test(error.code)
    )
  }

  return unavailableMessages.has(error.message)
}
