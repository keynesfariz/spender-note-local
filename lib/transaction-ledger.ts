import { DEFAULT_LEDGER_PARAMS } from "./api/transactions"
import type { PaginatedTransactionsResponse } from "./api/types.generated"

export const TRANSACTION_SOURCE_VALUES = ["all", "gmail", "manual"] as const
export type TransactionSourceFilter =
  (typeof TRANSACTION_SOURCE_VALUES)[number]

export type LedgerUrlFilters = {
  from: string | null
  to: string | null
  range: "all" | null
  search: string
  category: string
  tag: string
  accountId: string
  source: TransactionSourceFilter
  unreviewed: boolean
}

export function buildLedgerParams(filters: LedgerUrlFilters) {
  const isAllDates = filters.range === "all"
  const isRelativeRange = !isAllDates && !filters.from
  return {
    isAllDates,
    isRelativeRange,
    ledgerParams: {
      ...DEFAULT_LEDGER_PARAMS,
      ledgerRange: isAllDates ? ("all" as const) : ("dates" as const),
      startDate: isAllDates ? undefined : (filters.from ?? undefined),
      endDate: isAllDates ? undefined : (filters.to ?? undefined),
      category: filters.category || undefined,
      tag: filters.tag || undefined,
      accountId: filters.accountId === "all" ? undefined : filters.accountId,
      sourceType: filters.source === "all" ? undefined : filters.source,
      search: filters.search.trim() || undefined,
      unreviewedOnly: filters.unreviewed || undefined,
    },
  }
}

export function getRelativeLedgerRefetchInterval(
  boundary: string | undefined,
  status: "pending" | "error" | "success",
  now = Date.now()
): number | false {
  if (!boundary || status === "error") return false
  return Math.max(1_000, Date.parse(boundary) - now)
}

export function getLedgerFreshness({
  isRelativeRange,
  ledger,
  mountedAt,
  timezone,
}: {
  isRelativeRange: boolean
  ledger:
    | Pick<
        NonNullable<PaginatedTransactionsResponse["ledger"]>,
        "configured" | "timezone" | "nextDayUtc"
      >
    | null
    | undefined
  mountedAt: number
  timezone: string | null | undefined
}) {
  const ledgerExpired =
    isRelativeRange &&
    Boolean(ledger?.nextDayUtc && Date.parse(ledger.nextDayUtc) <= mountedAt)
  const localeMismatch = Boolean(
    timezone && ledger?.configured && ledger.timezone !== timezone
  )
  return {
    ledgerExpired,
    localeMismatch,
    displayLedger: !ledgerExpired && !localeMismatch,
  }
}
