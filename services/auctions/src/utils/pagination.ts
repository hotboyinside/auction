import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import { equalCredentials, hmac } from '../modules/auth/utils/credentials.js'

export function createPagination(secret: string, namespace: string) {
  function signCursor(payload: string) {
    return hmac(secret, namespace + '-cursor:' + payload).toString('base64url')
  }

  function encodeCursor<T>(scope: string, value: T) {
    const payload = Buffer.from(JSON.stringify([scope, value])).toString(
      'base64url',
    )

    return payload + '.' + signCursor(payload)
  }

  function decodeCursor<T>(
    scope: string,
    value: string | undefined,
  ): T | undefined {
    if (value === undefined) {
      return
    }

    const [payload, signature, extra] = value.split('.')

    if (
      payload &&
      signature &&
      extra === undefined &&
      equalCredentials(signature, signCursor(payload))
    ) {
      // Разбираем только курсоры с проверенной подписью этого сервиса.
      const [cursorScope, cursor] = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as [string, T]

      if (cursorScope === scope) {
        return cursor
      }
    }

    throw new HttpProblem(
      400,
      apiErrorCodes.invalidRequest,
      'The cursor is invalid for this query',
    )
  }

  function page<Row, View, Cursor>(
    rows: Row[],
    limit: number,
    scope: string,
    cursorFor: (row: Row) => Cursor,
    toView: (row: Row) => View,
  ) {
    const last = rows.length > limit ? rows[limit - 1] : undefined

    return {
      data: rows.slice(0, limit).map(toView),
      pagination: {
        nextCursor: last ? encodeCursor(scope, cursorFor(last)) : null,
      },
    }
  }

  return { decodeCursor, page }
}
