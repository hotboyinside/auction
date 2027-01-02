import { orderLimits } from '@auction/api-client/limits'
import { z } from 'zod'

export const messageLimitText = `${orderLimits.maxMessageLength.toLocaleString('ru-RU')} символов`
export const cancellationLimitText = `${orderLimits.maxCancellationReasonLength.toLocaleString('ru-RU')} символов`

// OpenAPI считает кодовые точки. Обычный string.length считает пары суррогатов дважды.
export const messageSchema = z
  .string()
  .trim()
  .min(1, 'Введите сообщение')
  .refine(
    (value) => Array.from(value).length <= orderLimits.maxMessageLength,
    `Сократите сообщение до ${messageLimitText}`,
  )
