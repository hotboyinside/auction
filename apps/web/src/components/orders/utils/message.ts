import { z } from 'zod'

// OpenAPI считает кодовые точки. Обычный string.length считает пары суррогатов дважды.
export const messageSchema = z
  .string()
  .trim()
  .min(1, 'Введите сообщение')
  .refine(
    (value) => Array.from(value).length <= 3000,
    'Сократите сообщение до 3 000 символов',
  )
