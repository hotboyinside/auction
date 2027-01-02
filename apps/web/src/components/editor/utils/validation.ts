import { editorLimits, orderLimits } from '@auction/api-client/limits'
import { z } from 'zod'
import { requiredText } from '../../../schemas/text.schema'

export const reasonSchema = z.object({
  reason: requiredText(editorLimits.maxReasonLength),
})
export const replySchema = z.object({
  message: requiredText(orderLimits.maxMessageLength),
  status: z.enum(['waiting', 'resolved']),
})

export const utcDateTime = z.iso
  .datetime({
    local: true,
    error: 'Укажите дату и время',
  })
  .refine(
    (value) =>
      !value.startsWith('0000-') &&
      !value.endsWith('Z') &&
      Number.isFinite(Date.parse(value + 'Z')),
    'Укажите дату и время',
  )
  .transform((value) => new Date(value + 'Z').toISOString())

export const scheduleSchema = z.object({ resumeAt: utcDateTime })
