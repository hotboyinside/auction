import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { databaseTime, withTransaction } from '../../../utils/postgres.js'

export type Session = {
  id: string
  userId: string
  expiresAt: Date
}

export type SessionTokens = {
  id: string
  accessExpiresAt: Date
  rotatedAt: Date | null
}

type RefreshToken = { id: string; usedAt: Date | null }
type NewTokens = SessionTokens & {
  accessDigest: string
  refreshDigest: string
}

type SessionWithTokens = Session & { tokens: SessionTokens | undefined }

type Challenge = {
  id: string
  codeDigest: string
  email: string
  expiresAt: Date
  failedAttempts: number
  returnTo: string | null
  sessionId: string | null
}

type NewSession = Pick<Session, 'id' | 'expiresAt'>

const sessionProjection =
  'sessions.id, sessions.account_id AS "userId", sessions.expires_at AS "expiresAt"'

const activeSession =
  'sessions.revoked_at IS NULL AND sessions.expires_at > clock_timestamp()'

async function findCurrentTokens(client: PoolClient, sessionId: string) {
  const {
    rows: [tokens],
  } = await client.query<SessionTokens>(
    `SELECT id, access_expires_at AS "accessExpiresAt", rotated_at AS "rotatedAt"
       FROM auctions.session_tokens
      WHERE session_id = $1 AND refresh_used_at IS NULL`,
    [sessionId],
  )

  return tokens
}

async function insertTokens(
  client: PoolClient,
  sessionId: string,
  tokens: NewTokens,
) {
  await client.query(
    `INSERT INTO auctions.session_tokens
       (id, session_id, access_digest, refresh_digest, access_expires_at, rotated_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      tokens.id,
      sessionId,
      tokens.accessDigest,
      tokens.refreshDigest,
      tokens.accessExpiresAt,
      tokens.rotatedAt,
    ],
  )
}

async function revoke(client: Pool | PoolClient, sessionId: string) {
  await client.query(
    'UPDATE auctions.sessions SET revoked_at = clock_timestamp() WHERE id = $1 AND revoked_at IS NULL',
    [sessionId],
  )
}

export function createSessionRepository(pool: Pool) {
  return {
    async withChallenge<T>(
      challengeId: string,
      guestId: string,
      operation: (input: {
        challenge: Challenge | undefined
        now: Date
        recordFailure: () => Promise<void>
        findSession: (id: string) => Promise<SessionWithTokens | undefined>
        createSession: (
          email: string,
          session: NewSession,
          tokens: NewTokens,
        ) => Promise<Session>
      }) => Promise<T>,
    ) {
      return withTransaction(pool, async (client) => {
        const {
          rows: [challenge],
        } = await client.query<Challenge>(
          `SELECT id, code_digest AS "codeDigest", email, expires_at AS "expiresAt",
                  failed_attempts AS "failedAttempts", return_to AS "returnTo", session_id AS "sessionId"
             FROM auctions.email_challenges WHERE id = $1 AND guest_id = $2 FOR NO KEY UPDATE`,
          [challengeId, guestId],
        )

        return operation({
          challenge,
          now: await databaseTime(client),
          async recordFailure() {
            await client.query(
              'UPDATE auctions.email_challenges SET failed_attempts = failed_attempts + 1 WHERE id = $1',
              [challengeId],
            )
          },
          async findSession(id) {
            const {
              rows: [session],
            } = await client.query<Session>(
              `SELECT ${sessionProjection} FROM auctions.sessions
                WHERE sessions.id = $1 AND ${activeSession} FOR NO KEY UPDATE`,
              [id],
            )

            if (session) {
              return { ...session, tokens: await findCurrentTokens(client, id) }
            }
          },
          async createSession(email, { id, expiresAt }, tokens) {
            await client.query(
              'INSERT INTO auctions.accounts (id, email) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING',
              [randomUUID(), email],
            )

            const {
              rows: [session],
            } = await client.query<Session>(
              `INSERT INTO auctions.sessions (id, account_id, expires_at)
                 SELECT $1, id, $2 FROM auctions.accounts WHERE email = $3
               RETURNING id, account_id AS "userId", expires_at AS "expiresAt"`,
              [id, expiresAt, email],
            )

            if (!session) {
              throw new Error('PostgreSQL did not create the session')
            }

            await insertTokens(client, id, tokens)
            await client.query(
              'UPDATE auctions.email_challenges SET session_id = $1 WHERE id = $2',
              [id, challengeId],
            )

            return session
          },
        })
      })
    },
    async withRefresh<T>(
      digest: string,
      operation: (input: {
        session: Session
        presented: RefreshToken
        current: SessionTokens
        now: Date
        rotate: (next: NewTokens) => Promise<void>
        revoke: () => Promise<void>
      }) => Promise<T>,
    ) {
      return withTransaction(pool, async (client) => {
        const {
          rows: [session],
        } = await client.query<Session>(
          `SELECT ${sessionProjection} FROM auctions.sessions
             JOIN auctions.session_tokens ON session_tokens.session_id = sessions.id
            WHERE session_tokens.refresh_digest = $1 AND ${activeSession}
              FOR NO KEY UPDATE OF sessions`,
          [digest],
        )

        if (!session) {
          return
        }

        // Read rotation state after taking the session lock.
        const {
          rows: [presented],
        } = await client.query<RefreshToken>(
          `SELECT id, refresh_used_at AS "usedAt"
             FROM auctions.session_tokens WHERE refresh_digest = $1`,
          [digest],
        )

        const now = await databaseTime(client)

        if (session.expiresAt <= now) {
          return
        }

        const current = await findCurrentTokens(client, session.id)

        if (!presented || !current) {
          throw new Error('PostgreSQL did not return session tokens')
        }

        return operation({
          session,
          presented,
          current,
          now,
          async rotate(next) {
            await client.query(
              'UPDATE auctions.session_tokens SET refresh_used_at = $1 WHERE id = $2',
              [now, presented.id],
            )
            await insertTokens(client, session.id, next)
          },
          revoke: () => revoke(client, session.id),
        })
      })
    },
    async findActiveSession(
      tokenDigest: string,
      credential: 'access' | 'refresh' = 'access',
    ) {
      const byToken =
        credential === 'refresh'
          ? 'session_tokens.refresh_digest = $1'
          : 'session_tokens.access_digest = $1 AND session_tokens.access_expires_at > clock_timestamp()'

      const legacy =
        credential === 'refresh'
          ? ''
          : `UNION ALL SELECT ${sessionProjection} FROM auctions.sessions
            WHERE sessions.token_digest = $1 AND ${activeSession}`

      const {
        rows: [session],
      } = await pool.query<Session>(
        `SELECT ${sessionProjection} FROM auctions.sessions
           JOIN auctions.session_tokens ON session_tokens.session_id = sessions.id
          WHERE ${byToken} AND ${activeSession}
          ${legacy}`,
        [tokenDigest],
      )

      return session
    },
    revoke: (id: string) => revoke(pool, id),
  }
}

export type SessionRepository = ReturnType<typeof createSessionRepository>
