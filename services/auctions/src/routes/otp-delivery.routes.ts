import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem, type JsonSchemaToTsProvider } from '@auction/http'
import type { FastifyPluginAsync } from 'fastify'
import { createOtpDelivery } from '../modules/auth/email/otp-delivery.js'
import { equalCredentials } from '../modules/auth/utils/credentials.js'
import { getPostgresPool } from '../plugins/postgres.js'

type Options = { secret: string; token: string }

const idProperty = { type: 'string', format: 'uuid' } as const

export const otpDeliveryRoutes: FastifyPluginAsync<Options> = async (
  app,
  { secret, token },
) => {
  const routes = app.withTypeProvider<JsonSchemaToTsProvider>()
  const delivery = createOtpDelivery(getPostgresPool(app), secret)

  routes.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')

    if (
      !equalCredentials(request.headers.authorization ?? '', 'Bearer ' + token)
    ) {
      throw new HttpProblem(403, apiErrorCodes.forbidden, 'Access denied')
    }
  })

  routes.post(
    '/internal/mail/otp/:id/claim',
    {
      schema: {
        params: {
          type: 'object',
          properties: { id: idProperty },
          required: ['id'],
        } as const,
      },
    },
    async (request) => delivery.claim(request.params.id),
  )

  routes.put(
    '/internal/mail/otp/:id/delivery/:leaseId',
    {
      schema: {
        params: {
          type: 'object',
          properties: { id: idProperty, leaseId: idProperty },
          required: ['id', 'leaseId'],
        } as const,
        body: {
          type: 'object',
          properties: { delivered: { type: 'boolean' } },
          required: ['delivered'],
          additionalProperties: false,
        } as const,
      },
    },
    async (request, reply) => {
      const { id, leaseId } = request.params
      const hasLease = await delivery.finish(
        id,
        leaseId,
        request.body.delivered,
      )

      return reply.code(hasLease ? 204 : 409).send()
    },
  )
}
