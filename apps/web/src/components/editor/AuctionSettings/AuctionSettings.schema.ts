import { auctionLimits } from '@auction/api-client/limits'
import { z } from 'zod'
import { requiredText } from '../../../schemas/text.schema'
import { utcDateTime } from '../utils/validation'

const { maxDurationSeconds } = auctionLimits
const seconds = z
  .string()
  .trim()
  .regex(/^\d+$/, 'Укажите целое число секунд')
  .transform(Number)
  .refine(
    (value) => value > 0 && value <= maxDurationSeconds,
    'От 1 до ' + maxDurationSeconds + ' секунд',
  )

export const auctionTimeZone = requiredText(
  auctionLimits.maxTimeZoneLength,
).refine((timeZone) => {
  if (/^[+-]/.test(timeZone)) {
    return false
  }

  try {
    new Intl.DateTimeFormat('ru-RU', { timeZone })

    return true
  } catch {
    return false
  }
}, 'Выберите часовой пояс')

export const settingsSchema = z.object({
  title: requiredText(auctionLimits.maxTitleLength),
  description: requiredText(auctionLimits.maxDescriptionLength),
  startsAt: utcDateTime,
  timeZone: auctionTimeZone,
  rules: z
    .object({
      initialDurationSeconds: seconds,
      extensionWindowSeconds: seconds,
      maximumDurationSeconds: seconds,
    })
    .refine(
      (rules) => rules.maximumDurationSeconds >= rules.initialDurationSeconds,
      {
        path: ['maximumDurationSeconds'],
        message: 'Максимум не может быть меньше начального времени',
      },
    ),
})

export type SettingsValues = z.input<typeof settingsSchema>
export type SettingsInput = z.infer<typeof settingsSchema>
