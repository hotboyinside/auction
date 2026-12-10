import { apiErrorCodes } from '@auction/api-client/error-codes'
import { HttpProblem } from './problem.js'

export const actorRoles = ['buyer', 'seller', 'editor'] as const
export type ActorRole = (typeof actorRoles)[number]

export type SessionActor = {
  userId: string
  roles: ActorRole[]
  hasEditorMfa: boolean
}

export const sessionIntrospectionPath = '/internal/auth/session/introspect'
export type SessionIntent = 'read' | 'write'

export function requireSessionActor<T>(actor: T | undefined): T {
  if (!actor) {
    throw new HttpProblem(
      401,
      apiErrorCodes.sessionRequired,
      'An active session is required',
    )
  }

  return actor
}

export function requireActorRole(actor: SessionActor, role: ActorRole) {
  if (
    !actor.roles.includes(role) ||
    (role === 'editor' && !actor.hasEditorMfa)
  ) {
    throw new HttpProblem(403, apiErrorCodes.forbidden, 'Access denied')
  }
}

export function requireResourceOwner(
  actor: SessionActor,
  ownerId: string | null | undefined,
) {
  if (ownerId !== actor.userId) {
    throw new HttpProblem(404, apiErrorCodes.notFound, 'Resource not found')
  }
}
