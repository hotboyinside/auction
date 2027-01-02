import { listingLimits } from '@auction/api-client/limits'
import { z } from 'zod'
import { requiredText } from '../../../schemas/text.schema'
import type { ListingInput } from '../utils/types'

// Собираем целые копейки из цифр, чтобы не округлять дробные рубли.
const price = z
  .string()
  .trim()
  .regex(/^\d+([.,]\d{1,2})?$/, 'Введите рубли и до двух знаков копеек')
  .transform((value) => {
    const [whole, fraction = ''] = value.split(/[.,]/)

    return Number(whole + fraction.padEnd(2, '0'))
  })
  .refine(Number.isSafeInteger, 'Слишком большая сумма')

const positivePrice = price.refine(
  (value) => value > 0,
  'Укажите сумму от одной копейки',
)

const {
  minEstimatedDays,
  maxEstimatedDays,
  minPhotos,
  maxPhotos,
  minRoutes,
  maxRoutes,
} = listingLimits

const city = z.guid('Выберите город').toLowerCase()
const destination = z.object({
  destinationCityId: city,
  priceMinor: price,
  estimatedDays: z
    .string()
    .trim()
    .regex(/^\d+$/, 'Укажите целое число дней')
    .transform(Number)
    .pipe(
      z
        .int('Укажите целое число дней')
        .min(minEstimatedDays, `От ${minEstimatedDays} дня`)
        .max(maxEstimatedDays, `До ${maxEstimatedDays} дней`),
    ),
})

export const listingSchema = z
  .object({
    title: requiredText(listingLimits.maxTitleLength),
    description: requiredText(listingLimits.maxDescriptionLength),
    condition: requiredText(listingLimits.maxConditionLength),
    provenance: requiredText(listingLimits.maxProvenanceLength),
    contents: requiredText(listingLimits.maxContentsLength),
    photoIds: z
      .array(z.guid('Загрузите фото заново').toLowerCase())
      .min(minPhotos, 'Добавьте хотя бы одно фото')
      .max(maxPhotos, `До ${maxPhotos} фото`)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        'Уберите повторяющиеся фото',
      ),
    categoryId: z.guid('Выберите категорию').toLowerCase(),
    startPriceMinor: positivePrice,
    bidStepMinor: positivePrice,
    shippingCityId: city,
    destinations: z
      .array(destination)
      .min(minRoutes, 'Добавьте направление')
      .max(maxRoutes, `До ${maxRoutes} направлений`),
  })
  .superRefine(({ startPriceMinor, bidStepMinor, destinations }, context) => {
    const remaining = Number.MAX_SAFE_INTEGER - startPriceMinor
    const seen = new Set<string>()

    if (bidStepMinor > remaining) {
      context.addIssue({
        code: 'custom',
        path: ['bidStepMinor'],
        message: 'Уменьшите стартовую цену или шаг',
      })
    }

    destinations.forEach(({ destinationCityId, priceMinor }, index) => {
      if (seen.has(destinationCityId)) {
        context.addIssue({
          code: 'custom',
          path: ['destinations', index, 'destinationCityId'],
          message: 'Этот город уже добавлен',
        })
      }

      seen.add(destinationCityId)

      if (priceMinor > remaining) {
        context.addIssue({
          code: 'custom',
          path: ['destinations', index, 'priceMinor'],
          message: 'Уменьшите стартовую цену или тариф',
        })
      }
    })
  })

export type ListingValues = z.input<typeof listingSchema>

function rubles(minor: number) {
  const fraction = minor % 100
  const whole = (minor - fraction) / 100

  return fraction
    ? whole + ',' + String(fraction).padStart(2, '0')
    : String(whole)
}

export function listingValues(input: ListingInput): ListingValues {
  return {
    ...input,
    startPriceMinor: rubles(input.startPriceMinor),
    bidStepMinor: rubles(input.bidStepMinor),
    destinations: input.destinations.map((route) => ({
      ...route,
      priceMinor: rubles(route.priceMinor),
      estimatedDays: String(route.estimatedDays),
    })),
  }
}

export function deliveryChanged(before: ListingInput, after: ListingInput) {
  if (
    before.shippingCityId !== after.shippingCityId ||
    before.destinations.length !== after.destinations.length
  ) {
    return true
  }

  const byCity = new Map(
    before.destinations.map((route) => [route.destinationCityId, route]),
  )

  return after.destinations.some(
    ({ destinationCityId, priceMinor, estimatedDays }) => {
      const old = byCity.get(destinationCityId)

      return (
        old?.priceMinor !== priceMinor || old.estimatedDays !== estimatedDays
      )
    },
  )
}
