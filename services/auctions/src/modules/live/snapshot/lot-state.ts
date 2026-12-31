import type { components } from '@auction/api-client'
import { apiErrorCodes } from '@auction/api-client/error-codes'
import { lotStatuses, type LotStatus } from '@auction/api-client/lot-statuses'
import { HttpProblem } from '@auction/http'
import {
  withdrawalReasons,
  type PublicReasonCode,
} from '../../../constants/auction-reasons.js'

export type LotStateRow = {
  lotId: string
  lotVersion: number
  status: LotStatus
  startPriceMinor: number
  bidStepMinor: number
  currentPriceMinor: number | null
  endsAt: string | null
  hardEndsAt: string | null
  finalizedAt: string | null
  publicReasonCode: PublicReasonCode | null
}

// Одна проекция для карточки лота, снимка, ответа на ставку и чтения решения.
// В SSE попадают только публичные поля, без владельца и идентификатора ставки.
export const lotStateSql = `jsonb_build_object(
  'lotId', l.id, 'lotVersion', l.version, 'status', l.status,
  'startPriceMinor', l.details -> 'startPriceMinor', 'bidStepMinor', l.details -> 'bidStepMinor',
  'currentPriceMinor', l.current_price_minor, 'endsAt', l.ends_at, 'hardEndsAt', l.hard_ends_at,
  'finalizedAt', COALESCE(w.recorded_at, l.finalized_at), 'publicReasonCode', w.public_reason_code
)`

export function toLotState(
  row: LotStateRow,
): components['schemas']['LotLiveState'] {
  const {
    lotId,
    lotVersion,
    status,
    currentPriceMinor,
    finalizedAt,
    publicReasonCode,
  } = row

  const state = {
    lotId,
    lotVersion,
    status,
    currentPriceMinor,
    endsAt: null,
    hardEndsAt: null,
    nextBidMinor: null,
    outcome: null,
  }

  if (status === lotStatuses.scheduled) {
    return state
  }

  if (status === lotStatuses.open || status === lotStatuses.suspended) {
    const nextBidMinor =
      currentPriceMinor === null
        ? row.startPriceMinor
        : currentPriceMinor + row.bidStepMinor

    if (row.endsAt && row.hardEndsAt && Number.isSafeInteger(nextBidMinor)) {
      return {
        ...state,
        nextBidMinor,
        endsAt: new Date(row.endsAt).toISOString(),
        hardEndsAt: new Date(row.hardEndsAt).toISOString(),
      }
    }
  } else if (
    finalizedAt &&
    (status !== lotStatuses.cancelled || publicReasonCode)
  ) {
    return {
      ...state,
      outcome: {
        status,
        finalizedAt: new Date(finalizedAt).toISOString(),
        finalPriceMinor: status === lotStatuses.sold ? currentPriceMinor : null,
        ...(publicReasonCode
          ? {
              publicReasonCode,
              publicReason: withdrawalReasons[publicReasonCode],
            }
          : { publicReason: null }),
      },
    }
  }

  throw new HttpProblem(
    503,
    apiErrorCodes.serviceUnavailable,
    'The lot state is temporarily unavailable',
  )
}
