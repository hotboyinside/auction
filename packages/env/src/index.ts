export type Env = Readonly<Record<string, string | undefined>>

export function readNodeEnv(env: Env) {
  const value = env.NODE_ENV ?? 'development'

  if (value !== 'development' && value !== 'test' && value !== 'production') {
    throw new Error('NODE_ENV must be development, test or production')
  }

  return value
}

export function readString(env: Env, key: string, fallback: string): string {
  const value = env[key] ?? fallback

  if (!value.trim()) {
    throw new Error(key + ' must not be empty')
  }

  return value
}

export function readServiceToken(env: Env, key: string): string | undefined {
  const token = env[key]

  if (
    token !== undefined &&
    (token.length < 32 || /[^A-Za-z0-9_-]/.test(token))
  ) {
    throw new Error(key + ' must contain at least 32 Base64URL characters')
  }

  return token
}

export function readPort(env: Env, key: string, fallback: number): number {
  const raw = env[key]

  if (raw === undefined) {
    return fallback
  }

  const port = Number(raw)

  if (!/^\d+$/.test(raw) || port < 1 || port > 65535) {
    throw new Error(key + ' must be an integer between 1 and 65535')
  }

  return port
}

export function readBoolean(env: Env, key: string, fallback = false): boolean {
  const value = env[key]

  if (value === undefined) {
    return fallback
  }

  if (value !== 'true' && value !== 'false') {
    throw new Error(key + ' must be true or false')
  }

  return value === 'true'
}

export function readUrl(
  env: Env,
  key: string,
  protocols: readonly string[],
): URL | undefined {
  const value = env[key]

  if (value === undefined) {
    return undefined
  }

  const url = URL.parse(value)

  if (!url || !protocols.includes(url.protocol)) {
    throw new Error(
      key + ' must be a URL with protocol ' + protocols.join(' or '),
    )
  }

  return url
}
