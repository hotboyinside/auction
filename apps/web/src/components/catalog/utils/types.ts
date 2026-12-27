import type { components } from '@auction/api-client'

type Schemas = components['schemas']

export type Auction = Schemas['Auction']
export type AuctionSummary = Schemas['AuctionSummary']
export type Lot = Schemas['Lot']
export type LotSummary = Schemas['LotSummary']
export type LotLiveState = Schemas['LotLiveState']
export type ReminderInput = Schemas['ReminderInput']
export type ReminderRequest = Schemas['ReminderRequest']
