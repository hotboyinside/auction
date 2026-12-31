import { emailField } from '@auction/api-client/validation'
import { z } from 'zod'

export const emailSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Введите email')
    .max(emailField.maxLength, 'Слишком длинный email')
    .regex(
      new RegExp(emailField.pattern, 'u'),
      'Введите email в формате name@example.com',
    ),
})

export type EmailValues = z.infer<typeof emailSchema>
