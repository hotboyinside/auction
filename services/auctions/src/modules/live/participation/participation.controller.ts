import type { FastifyRequest } from 'fastify'
import { createRequestAccess } from '../../../utils/request-access.js'
import type { createSessionService } from '../../auth/session/session.service.js'
import type { createParticipationService } from './participation.service.js'

export function createParticipationController(
  sessions: ReturnType<typeof createSessionService>,
  service: ReturnType<typeof createParticipationService>,
  auth: { origin: string; secret: string },
) {
  const { getAudience } = createRequestAccess(sessions, auth)

  return async (request: FastifyRequest<{ Params: { lotId: string } }>) => {
    const { actorId } = await getAudience(request, 'owner')

    return service.get(request.params.lotId.toLowerCase(), actorId)
  }
}
