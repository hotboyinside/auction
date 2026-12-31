import { emailCodeField } from '@auction/api-client/validation'
import { z } from 'zod'

export const codeSchema = z.object({
  code: z
    .string()
    .regex(
      new RegExp(emailCodeField.pattern, 'u'),
      'Введите шесть цифр из письма',
    ),
})

export type CodeValues = z.infer<typeof codeSchema>
