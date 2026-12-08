import type { JsonSchemaToTsProvider } from '@auction/http'
import type { FastifyPluginAsync } from 'fastify'
import {
  createEmailChallengeController,
  type EmailChallengeDependencies,
} from '../modules/auth/email/email-challenge.controller.js'
import { createEmailChallengeStore } from '../modules/auth/email/email-challenge.repository.js'
import { getPostgresPool } from '../plugins/postgres.js'
import {
  challengeBody,
  challengeHeaders,
  challengeResponse,
} from '../modules/auth/email/email-challenge.schemas.js'

type EmailChallengeRouteOptions = Omit<EmailChallengeDependencies, 'store'> & {
  store?: EmailChallengeDependencies['store']
}

export const emailChallengeRoutes: FastifyPluginAsync<
  EmailChallengeRouteOptions
> = async (app, { store, ...config }) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const { getOrSetGuestCookie, requestEmailCode } =
    createEmailChallengeController({
      ...config,
      store: store ?? createEmailChallengeStore(getPostgresPool(app)),
    })

  routes.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
  })

  routes.route({
    method: 'POST',
    url: '/internal/auth/guest-context',
    handler: getOrSetGuestCookie,
  })

  routes.route({
    method: 'POST',
    url: '/api/v1/auth/email-challenges',
    schema: {
      headers: challengeHeaders,
      body: challengeBody,
      response: { 202: challengeResponse },
    },
    handler: requestEmailCode,
  })
}
