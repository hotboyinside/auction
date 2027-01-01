import type {
  Auction,
  Lot,
  LotLiveState,
  LotSummary,
  ReminderRequest,
} from './types'

const sheet = new URL(
  '../../../../../../docs/prototype/assets/design-variants-products.png',
  import.meta.url,
).href

export const photos = {
  console: sheet + '#console',
  case: sheet + '#case',
  gamepad: sheet + '#gamepad',
  player: sheet + '#player',
  display: sheet + '#display',
  cartridge: sheet + '#cartridge',
}

export const auction: Auction = {
  id: '2c59581a-a896-42ef-9aa4-40292af00acb',
  title: 'Игры и музыка в кармане',
  description:
    'Игровая консоль, геймпад, картридж и CD-плеер из коллекций начала нулевых.',
  startsAt: '2026-12-27T16:00:00.000Z',
  timeZone: 'Europe/Moscow',
  status: 'scheduled',
  publicUrl: '#auction',
  rules: {
    initialDurationSeconds: 90,
    extensionWindowSeconds: 20,
    maximumDurationSeconds: 300,
  },
}

export const cancelled: Auction = {
  ...auction,
  status: 'cancelled',
  publicReasonCode: 'all_lots_withdrawn',
  publicReason:
    'The auction was cancelled before it started because all lots were withdrawn',
}

function summary(
  position: number,
  title: string,
  thumbnailUrl: string,
  startPriceMinor: number,
): LotSummary {
  return {
    id: '0bdfc266-45fd-402f-ae63-a55ad1daaaf' + position,
    auctionId: auction.id,
    title,
    publicUrl: '#lot-' + position,
    position,
    thumbnailUrl,
    startPriceMinor,
    status: 'scheduled',
  }
}

export const consoleLot = summary(
  2,
  'Портативная консоль',
  photos.console,
  300_000,
)
export const lots = [
  summary(1, 'Картридж в коробке', photos.case, 95_000),
  consoleLot,
  summary(3, 'Проводной геймпад', photos.gamepad, 120_000),
  summary(4, 'Карманный CD-плеер', photos.player, 180_000),
]

export const scheduled: LotLiveState = {
  lotId: consoleLot.id,
  lotVersion: 1,
  status: 'scheduled',
  currentPriceMinor: null,
  nextBidMinor: null,
  endsAt: null,
  hardEndsAt: null,
  outcome: null,
}

export const opened: LotLiveState = {
  ...scheduled,
  lotVersion: scheduled.lotVersion + 1,
  status: 'open',
  nextBidMinor: consoleLot.startPriceMinor,
  endsAt: '2026-12-27T16:04:30.000Z',
  hardEndsAt: '2026-12-27T16:08:00.000Z',
}

const bidStepMinor = 20_000
const acceptedBidCount = 7
// Первая ставка равна стартовой цене. Каждая принятая ставка повышает версию.
const currentPriceMinor =
  consoleLot.startPriceMinor + (acceptedBidCount - 1) * bidStepMinor

export const active: LotLiveState = {
  ...opened,
  lotVersion: opened.lotVersion + acceptedBidCount,
  currentPriceMinor,
  nextBidMinor: currentPriceMinor + bidStepMinor,
}

const finalized = {
  finalizedAt: '2026-12-27T16:04:30.000Z',
  finalPriceMinor: null,
  publicReason: null,
}

export const sold: LotLiveState = {
  ...scheduled,
  lotVersion: active.lotVersion + 1,
  status: 'sold',
  currentPriceMinor,
  outcome: { ...finalized, status: 'sold', finalPriceMinor: currentPriceMinor },
}

export const unsold: LotLiveState = {
  ...scheduled,
  lotVersion: opened.lotVersion + 1,
  status: 'unsold',
  outcome: { ...finalized, status: 'unsold' },
}

export const withdrawal = {
  ...finalized,
  status: 'cancelled',
  finalizedAt: '2026-12-26T14:00:00.000Z',
  publicReasonCode: 'lot_withdrawn',
  publicReason: 'The editor withdrew this lot before bidding opened',
} satisfies NonNullable<LotLiveState['outcome']>

export const withdrawn: LotLiveState = {
  ...scheduled,
  lotVersion: scheduled.lotVersion + 1,
  status: 'cancelled',
  outcome: withdrawal,
}

export const lot: Lot = {
  ...consoleLot,
  description:
    'Консоль в дымчато-сером корпусе. Экран монохромный, громкость регулируется колёсиком сбоку.',
  contents: 'Консоль и игровой картридж. Батарейки в комплект не входят.',
  condition:
    'На защитном стекле мелкие царапины. Все кнопки проверены, звук работает.',
  provenance: 'Из личной коллекции продавца. Куплена в 2001 году.',
  seller: { displayName: 'Илья М.' },
  category: {
    id: '0570c840-d2ba-4360-8791-721284c9b454',
    name: 'Игровые приставки',
    parentId: null,
  },
  bidStepMinor,
  photoUrls: [photos.console, photos.display, photos.cartridge],
  live: scheduled,
}

export const longTitle =
  'Портативная игровая консоль в полупрозрачном корпусе с картриджем, инструкцией на японском языке и чехлом для поездок'

export const subscription: ReminderRequest = {
  id: '39125563-1614-4216-9976-e46136ad084a',
  status: 'subscribed',
  createdAt: '2026-12-26T12:15:00.000Z',
}

export const target = { targetType: 'lot', targetId: lot.id } as const
