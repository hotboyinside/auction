import { sellerLimits } from '@auction/api-client/limits'
import { z } from 'zod'
import { requiredText } from '../../../schemas/text.schema'

export const profileSchema = z.object({
  displayName: requiredText(sellerLimits.maxDisplayNameLength),
  phone: requiredText(sellerLimits.maxPhoneLength),
  shippingCityId: z.guid('Выберите город отправки').toLowerCase(),
  acceptsDispatchTerms: z
    .boolean()
    .refine(Boolean, 'Подтвердите готовность отправлять вещи')
    .transform(() => true as const),
})

export type ProfileValues = z.input<typeof profileSchema>
