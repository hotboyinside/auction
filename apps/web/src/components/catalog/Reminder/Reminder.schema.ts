import { z } from 'zod'

export const maxEmailLength = 254

export const reminderSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Введите email')
    .max(maxEmailLength, 'Слишком длинный email')
    .pipe(z.email('Введите email в формате name@example.com')),
})

export type ReminderForm = z.infer<typeof reminderSchema>
