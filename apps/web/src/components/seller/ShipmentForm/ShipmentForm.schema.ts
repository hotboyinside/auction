import { deliveryLimits } from '@auction/api-client/limits'
import { z } from 'zod'
import { requiredText } from '../../../schemas/text.schema'

export const shipmentSchema = z.object({
  trackingNumber: requiredText(deliveryLimits.maxTrackingNumberLength),
})

export type ShipmentValues = z.infer<typeof shipmentSchema>
