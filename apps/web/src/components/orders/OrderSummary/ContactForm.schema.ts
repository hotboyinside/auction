import {
  isValidContactText,
  recipientNameField,
  recipientPhoneField,
} from '@auction/api-client/validation'
import { z } from 'zod'

export const contactSchema = z.object({
  recipientName: z
    .string()
    .refine(
      (value) => isValidContactText(value, recipientNameField),
      'Введите имя получателя до ' + recipientNameField.maxLength + ' символов',
    ),
  recipientPhone: z
    .string()
    .refine(
      (value) => value === '' || isValidContactText(value, recipientPhoneField),
      'Введите телефон до ' +
        recipientPhoneField.maxLength +
        ' символов или оставьте поле пустым',
    ),
})

export type ContactValues = z.infer<typeof contactSchema>
