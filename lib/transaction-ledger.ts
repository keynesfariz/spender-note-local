import {
  DEFAULT_LEDGER_PARAMS,
  type TransactionKind,
  type TransactionSort,
} from "./api/transactions"
import type {
  PaginatedTransactionsResponse,
  TransactionListItem,
} from "./api/types.generated"

export { TRANSACTION_SORT_VALUES } from "./api/transactions"
export type { TransactionSort }

export const TRANSACTION_SOURCE_VALUES = ["all", "gmail", "manual"] as const
export type TransactionSourceFilter = (typeof TRANSACTION_SOURCE_VALUES)[number]

type LedgerUrlFilters = {
  from: string | null
  to: string | null
  range: "all" | null
  search: string
  category: string
  tag: string
  accountId: string
  source: TransactionSourceFilter
  sort: TransactionSort
  unreviewed: boolean
  untagged: boolean
  uncategorized: boolean
  type: TransactionKind | null
  minAmount: string | null
  maxAmount: string | null
}

function nonEmpty(value: string | null | undefined): string | undefined {
  return value || undefined
}

function excludeAll<T extends string>(value: T): Exclude<T, "all"> | undefined {
  return value === "all" ? undefined : (value as Exclude<T, "all">)
}

export function buildLedgerParams(filters: LedgerUrlFilters) {
  const minAmountMinor = filters.minAmount
    ? Number.parseInt(filters.minAmount, 10)
    : undefined
  const maxAmountMinor = filters.maxAmount
    ? Number.parseInt(filters.maxAmount, 10)
    : undefined
  const isAllDates = filters.range === "all"
  const isRelativeRange = !isAllDates && !filters.from
  const dateRange = isAllDates
    ? { ledgerRange: "all" as const, startDate: undefined, endDate: undefined }
    : {
        ledgerRange: "dates" as const,
        startDate: filters.from ?? undefined,
        endDate: filters.to ?? undefined,
      }

  return {
    isAllDates,
    isRelativeRange,
    ledgerParams: {
      ...DEFAULT_LEDGER_PARAMS,
      ...dateRange,
      category: nonEmpty(filters.category),
      tag: nonEmpty(filters.tag),
      accountId: excludeAll(filters.accountId),
      sourceType: excludeAll(filters.source),
      search: nonEmpty(filters.search.trim()),
      sort: filters.sort !== "newest" ? filters.sort : undefined,
      unreviewedOnly: filters.unreviewed || undefined,
      untaggedOnly: filters.untagged || undefined,
      uncategorizedOnly: filters.uncategorized || undefined,
      kind: filters.type ?? undefined,
      minAmountMinor: Number.isFinite(minAmountMinor)
        ? minAmountMinor
        : undefined,
      maxAmountMinor: Number.isFinite(maxAmountMinor)
        ? maxAmountMinor
        : undefined,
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

export function getTotalPages(totalCount: number, pageSize: number): number {
  if (pageSize <= 0) return 1
  return Math.max(1, Math.ceil(Math.max(0, totalCount) / pageSize))
}

export function clampPage(page: number, totalPages: number): number {
  const safeTotal = Math.max(1, Math.floor(totalPages))
  const safePage = Number.isFinite(page) ? Math.floor(page) : 1
  return Math.min(Math.max(1, safePage), safeTotal)
}

export function deriveEffectivePage({
  requestedPage,
  totalCount,
  pageSize,
}: {
  requestedPage: number
  totalCount: number | undefined
  pageSize: number
}): { page: number; totalPages: number; wasClamped: boolean } {
  const safeRequested = Math.max(
    1,
    Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1
  )
  if (totalCount === undefined) {
    return { page: safeRequested, totalPages: 1, wasClamped: false }
  }
  const totalPages = getTotalPages(totalCount, pageSize)
  const page = clampPage(safeRequested, totalPages)
  return { page, totalPages, wasClamped: page !== safeRequested }
}

export function selectVisibleSelectedIds(
  transactions: readonly Pick<TransactionListItem, "id">[],
  selectedIds: readonly string[]
): string[] {
  if (selectedIds.length === 0 || transactions.length === 0) return []
  const visibleIds = new Set(transactions.map((tx) => tx.id))
  return selectedIds.filter((id) => visibleIds.has(id))
}

export function selectSelectedTransactions<
  T extends Pick<TransactionListItem, "id">,
>(transactions: readonly T[], selectedIds: readonly string[]): T[] {
  if (selectedIds.length === 0 || transactions.length === 0) return []
  const idSet = new Set(selectedIds)
  return transactions.filter((tx) => idSet.has(tx.id))
}

export function toggleSelectedId(
  selectedIds: readonly string[],
  id: string,
  checked: boolean
): string[] {
  if (checked) {
    return selectedIds.includes(id) ? [...selectedIds] : [...selectedIds, id]
  }
  if (!selectedIds.includes(id)) return [...selectedIds]
  return selectedIds.filter((existing) => existing !== id)
}

export function selectAllIds(
  selectedIds: readonly string[],
  ids: readonly string[],
  checked: boolean
): string[] {
  if (!checked) {
    return selectedIds.length === 0 ? [...selectedIds] : []
  }
  return [...ids]
}
