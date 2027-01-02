import assert from 'node:assert/strict'
import { randomInt, randomUUID } from 'node:crypto'
import { buildApp } from '../../../services/auctions/dist/app.js'
import { readConfig } from '../../../services/auctions/dist/config.js'
import { emailChallengeTiming } from '../../../services/auctions/dist/constants/timing.js'
import { createEmailChallengeStore } from '../../../services/auctions/dist/modules/auth/email/email-challenge.repository.js'
import { createSessionRepository } from '../../../services/auctions/dist/modules/auth/session/session.repository.js'
import { createSessionService } from '../../../services/auctions/dist/modules/auth/session/session.service.js'
import { emailCodeDigest } from '../../../services/auctions/dist/modules/auth/utils/credentials.js'
import { getPostgresPool } from '../../../services/auctions/dist/plugins/postgres.js'

const { fixtureEnabled, databaseUrl, emailChallenge } = readConfig()
assert.ok(fixtureEnabled && databaseUrl && emailChallenge)
const app = buildApp({ databaseUrl })

try {
  await app.ready()
  const pool = getPostgresPool(app)
  const { secret } = emailChallenge
  const id = randomUUID()
  const guestId = randomUUID()
  const email = process.argv[2] ?? randomUUID() + '@example.test'
  const code = String(randomInt(1_000_000)).padStart(6, '0')

  // Для тестов предметной области готовим код без отправки письма и без общего IP стенда.
  await createEmailChallengeStore(pool).withRequest(
    {
      guestId,
      requestKey: randomUUID(),
      email,
      clientScope: 'fixture:' + guestId,
      returnTo: null,
    },
    async (transaction, now) => {
      await transaction.insert(
        {
          id,
          email,
          returnTo: null,
          expiresAt: new Date(
            now.getTime() + emailChallengeTiming.challengeLifetimeMs,
          ),
          resendAfter: new Date(
            now.getTime() + emailChallengeTiming.resendIntervalMs,
          ),
        },
        now,
        emailCodeDigest(secret, id, code),
      )
    },
  )

  const sessions = createSessionService(createSessionRepository(pool), secret)
  const result = await sessions.confirm(id, guestId, code)
  assert.equal(result.kind, 'confirmed')
  const { userId, csrfToken, roles } = result.session
  assert.deepEqual(roles, ['buyer'])
  const cookie = result.cookies
    .find((value) => value.startsWith('__Host-auction-session='))
    .split(';')[0]
  process.stdout.write(JSON.stringify({ userId, csrfToken, cookie }))
} finally {
  await app.close()
}
