import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from '@auction/http'
import type { createIdempotentCommands, JsonValue } from '@auction/postgres'
import type { PoolClient } from 'pg'

export type WriteContext = {
  actorId: string
  key: string
  ifMatch: string | undefined
  authorize: (client: PoolClient) => Promise<void>
}

export function createCommandRunner(
  commands: ReturnType<typeof createIdempotentCommands>,
) {
  async function run(
    context: WriteContext,
    operation: string,
    targetId: string | null,
    body: JsonValue,
    execute: (client: PoolClient) => Promise<string>,
  ) {
    const result = await commands.run({
      ...context,
      operation,
      targetId,
      body,
      execute,
    })

    if (result.kind === 'keyReused') {
      throw new HttpProblem(
        409,
        apiErrorCodes.idempotencyKeyReused,
        'This idempotency key was already used with different data',
      )
    }

    return result
  }

  return run
}
