import { auctionLimits } from '@auction/api-client/limits'
import type { AuctionSnapshot } from '@auction/api-client'
import { publicAuctionStatuses } from '@auction/api-client/auction-statuses'
import {
  lotOutcomeStatuses,
  lotStatuses,
} from '@auction/api-client/lot-statuses'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const dateTime =
  /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i

const lotStates = Object.values(lotStatuses)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isVersion(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function isNullableMoney(value: unknown) {
  return (
    value === null ||
    (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
  )
}

function isDateTime(value: unknown) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    return false
  }

  // Date.parse сам переносит, например, 31 февраля на следующий месяц.
  const day = dateTime.exec(value)?.[1]

  return day !== undefined && new Date(day).toISOString().startsWith(day)
}

function hasValidReason({
  publicReason,
  publicReasonCode,
}: Record<string, unknown>) {
  // При новом коде клиент может показать английский текст до обновления переводов.
  return (
    (publicReason === null ||
      (typeof publicReason === 'string' &&
        publicReason.length > 0 &&
        [...publicReason].length <= auctionLimits.maxPublicReasonLength)) &&
    (publicReasonCode === undefined ||
      (typeof publicReasonCode === 'string' && publicReasonCode.length > 0))
  )
}

function isNullableOutcome(value: unknown) {
  return (
    value === null ||
    (isRecord(value) &&
      lotOutcomeStatuses.some((status) => status === value.status) &&
      isDateTime(value.finalizedAt) &&
      isNullableMoney(value.finalPriceMinor) &&
      hasValidReason(value))
  )
}

function isNullableLot(value: unknown) {
  return (
    value === null ||
    (isRecord(value) &&
      typeof value.lotId === 'string' &&
      uuid.test(value.lotId) &&
      isVersion(value.lotVersion) &&
      lotStates.some((status) => status === value.status) &&
      isNullableMoney(value.currentPriceMinor) &&
      isNullableMoney(value.nextBidMinor) &&
      (value.endsAt === null || isDateTime(value.endsAt)) &&
      (value.hardEndsAt === null || isDateTime(value.hardEndsAt)) &&
      isNullableOutcome(value.outcome))
  )
}

export function isValidAuctionSnapshot(
  value: unknown,
  auctionId: string,
): value is AuctionSnapshot {
  return (
    isRecord(value) &&
    value.auctionId === auctionId &&
    uuid.test(auctionId) &&
    isVersion(value.auctionVersion) &&
    isDateTime(value.serverNow) &&
    publicAuctionStatuses.some((status) => status === value.status) &&
    isNullableLot(value.activeLot) &&
    isNullableLot(value.lastSettledLot) &&
    hasValidReason(value) &&
    (value.resumeAt === undefined ||
      value.resumeAt === null ||
      isDateTime(value.resumeAt))
  )
}
