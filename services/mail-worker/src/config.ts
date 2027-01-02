import {
  minSecretLength,
  readBoolean,
  readNodeEnv,
  readPort,
  readString,
  readUrl,
} from '@auction/env'

export function readConfig() {
  const env = process.env
  const isProduction = readNodeEnv(env) === 'production'
  const protocol = isProduction ? ['https:'] : ['http:', 'https:']
  const brokerUrl = readUrl(
    env,
    'MAIL_RABBIT_URL',
    isProduction ? ['amqps:'] : ['amqp:', 'amqps:'],
  )

  const auctionsOrigin = readUrl(env, 'MAIL_AUCTIONS_ORIGIN', protocol)
  const publicOrigin = readUrl(env, 'MAIL_PUBLIC_ORIGIN', protocol)
  const token = readString(env, 'MAIL_WORKER_TOKEN', '')
  const requiresTls = readBoolean(env, 'MAIL_SMTP_REQUIRE_TLS', true)
  const smtpUser = env.MAIL_SMTP_USER
  const smtpPassword = env.MAIL_SMTP_PASSWORD

  if (
    !brokerUrl ||
    !auctionsOrigin ||
    !publicOrigin ||
    token.trim().length < minSecretLength
  ) {
    throw new Error(
      'Mail worker requires its broker URL, auctions origin, public origin and service token',
    )
  }

  if (isProduction && !requiresTls) {
    throw new Error('Mail SMTP must require TLS in production')
  }

  if (Boolean(smtpUser) !== Boolean(smtpPassword)) {
    throw new Error('SMTP username and password must both be set')
  }

  return {
    brokerUrl: brokerUrl.href,
    auctionsOrigin,
    publicOrigin,
    token,
    from: readString(env, 'MAIL_FROM', ''),
    notificationOwners: {
      auctions: readUrl(env, 'MAIL_NOTIFICATION_AUCTIONS_ORIGIN', protocol),
      deals: readUrl(env, 'MAIL_NOTIFICATION_DEALS_ORIGIN', protocol),
    },
    smtp: {
      host: readString(env, 'MAIL_SMTP_HOST', ''),
      port: readPort(env, 'MAIL_SMTP_PORT', 587),
      requireTLS: requiresTls,
      secure: readBoolean(env, 'MAIL_SMTP_SECURE'),
      auth:
        smtpUser && smtpPassword
          ? { user: smtpUser, pass: smtpPassword }
          : undefined,
    },
  }
}
