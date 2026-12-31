import { active, consoleLot, lot } from '../../catalog/utils/fixtures'
import type {
  DeliveryOption,
  EmailChallenge,
  PickupDetails,
  QuotedDelivery,
  ShippingCity,
} from './types'

export const nextBidMinor = active.nextBidMinor ?? consoleLot.startPriceMinor
export const bidStepMinor = lot.bidStepMinor
export const updatedBidMinor = nextBidMinor + bidStepMinor
export const now = Date.parse('2026-12-27T16:03:00.000Z')
export const email = 'vera@example.test'
export const challenge: EmailChallenge = {
  id: '148b470f-5512-425a-935f-8fd5dabc2230',
  expiresAt: '2026-12-27T16:13:00.000Z',
  resendAfter: '2026-12-27T16:04:00.000Z',
}
export const cities = [
  { id: '0ebdcd3c-b491-47be-8e22-62434cd01beb', name: 'Иваново' },
  { id: '32bb38d5-d588-4321-a0b1-627432910f54', name: 'Москва' },
  { id: 'ba488c40-f777-45ff-b514-28018f8c9626', name: 'Тверь' },
] as const satisfies readonly ShippingCity[]

const ivanovo = { city: cities[0], priceMinor: 35_000, estimatedDays: 3 }
const moscow = { city: cities[1], priceMinor: 25_000, estimatedDays: 2 }

function option(
  {
    city,
    priceMinor,
    estimatedDays,
  }: { city: ShippingCity; priceMinor: number; estimatedDays: number },
  number: number,
  address: string,
): DeliveryOption {
  return {
    point: {
      id: '481a4a12-1152-4c0b-a6cc-e5102df8fbe' + number,
      cityId: city.id,
      city: city.name,
      address,
    },
    priceMinor,
    estimatedDays,
  }
}

export const options = [
  option(ivanovo, 1, 'проспект Ленина, 18'),
  option(ivanovo, 2, 'Почтовая улица, 9'),
  option(ivanovo, 3, 'улица 8 Марта, 32'),
  option(ivanovo, 4, 'Шереметевский проспект, 7'),
] as const

export const otherOptions = [
  option(moscow, 5, 'Тверская улица, 14'),
  option(moscow, 6, 'улица Большая Полянка, 6'),
] as const

export const details: PickupDetails = {
  [options[0].point.id]: { x: 25, y: 29, hours: 'Ежедневно с 9 до 21' },
  [options[1].point.id]: { x: 61, y: 44, hours: 'Ежедневно с 10 до 20' },
  [options[2].point.id]: { x: 80, y: 71 },
  [options[3].point.id]: { x: 35, y: 76, hours: 'Пн–сб с 9 до 19' },
  [otherOptions[0].point.id]: { x: 30, y: 27, hours: 'Ежедневно с 9 до 21' },
  [otherOptions[1].point.id]: { x: 65, y: 74, hours: 'Ежедневно с 10 до 22' },
}

export function quoteFor({
  point,
  priceMinor,
  estimatedDays,
}: DeliveryOption): QuotedDelivery {
  return {
    id: '33177cfc-8180-413f-a819-e654f299b1f' + point.id.slice(-1),
    lotId: consoleLot.id,
    pickupPoint: point,
    priceMinor,
    estimatedDays,
    status: 'quoted',
    expiresAt: '2026-12-27T16:18:00.000Z',
  }
}

export const quote = quoteFor(options[0])
