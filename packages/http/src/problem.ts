import {
  apiErrorCodes,
  type ApiErrorCode,
} from '@auction/api-client/error-codes'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

export const internalApiErrorCodes = {
  orderNotFound: 'ORDER_NOT_FOUND',
  serviceAuthFailed: 'SERVICE_AUTH_FAILED',
} as const

type ProblemCode =
  | ApiErrorCode
  | (typeof internalApiErrorCodes)[keyof typeof internalApiErrorCodes]

export class HttpProblem extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ProblemCode,
    title: string,
    options?: ErrorOptions,
  ) {
    super(title, options)
    this.name = 'HttpProblem'
  }
}

function sendProblem(
  request: FastifyRequest,
  reply: FastifyReply,
  { statusCode, code, message: title }: HttpProblem,
) {
  return reply
    .code(statusCode)
    .type('application/problem+json')
    .send({
      type: 'urn:auction:problem:' + code.toLowerCase(),
      title,
      status: statusCode,
      code,
      detail: title,
      requestId: request.id,
    })
}

export function installProblemHandlers(app: FastifyInstance) {
  app.setNotFoundHandler((request, reply) =>
    sendProblem(
      request,
      reply,
      new HttpProblem(404, apiErrorCodes.notFound, 'Route not found'),
    ),
  )

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpProblem) {
      if (error.statusCode >= 500) {
        request.log.error({ code: error.code }, error.message)
      }

      return sendProblem(request, reply, error)
    }

    if (error && typeof error === 'object' && 'statusCode' in error) {
      const { statusCode } = error

      if (
        typeof statusCode === 'number' &&
        statusCode >= 400 &&
        statusCode < 500
      ) {
        return sendProblem(
          request,
          reply,
          new HttpProblem(
            statusCode,
            apiErrorCodes.invalidRequest,
            'Request does not match the schema',
          ),
        )
      }
    }

    request.log.error(
      { errorName: error instanceof Error ? error.name : undefined },
      'Unexpected HTTP error',
    )

    return sendProblem(
      request,
      reply,
      new HttpProblem(
        500,
        apiErrorCodes.internalError,
        'Internal server error',
      ),
    )
  })
}
