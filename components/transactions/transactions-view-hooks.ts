"use client"

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import {
  parseAsBoolean,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from "nuqs"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { TransactionSourceFilter } from "@/components/transactions/transaction-list-filters"
import { useLedgerFreshnessPolling } from "@/hooks/use-ledger-freshness-polling"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import {
  deleteTransactionsApi,
  invalidateTransactionRelatedQueries,
  markTransactionsReviewedApi,
  TRANSACTIONS_PAGE_SIZE,
} from "@/lib/api/transactions"
import { triageSkippedTransactionsQuery } from "@/lib/api/triage"
import type {
  AccountOption,
  TransactionListItem,
} from "@/lib/api/types.generated"
import { buildCategoryIconMap } from "@/lib/categories"
import { getErrorMessage } from "@/lib/errors"
import {
  buildLedgerParams,
  clampPage,
  deriveEffectivePage,
  getTotalPages,
  selectAllIds,
  toggleSelectedId,
  TRANSACTION_SOURCE_VALUES,
} from "@/lib/transaction-ledger"
import {
  buildAccountFilterItems,
  buildCategoryFilterItems,
  buildTagFilterItems,
} from "@/lib/transaction-list"

export function getQueryErrorMessage(
  isError: boolean,
  error: unknown,
  fallback: string
): string | null {
  if (!isError) return null
  return getErrorMessage(error, fallback)
}

export function hasActiveTransactionFilters(filters: {
  search: string
  category: string
  tag: string
  accountId: string
  source: TransactionSourceFilter
  unreviewed: boolean
  untagged?: boolean
  uncategorized?: boolean
  type?: "expense" | "income" | "transfer" | null
  minAmount?: string | null
  maxAmount?: string | null
}): boolean {
  return [
    filters.search,
    filters.category,
    filters.tag,
    filters.accountId !== "all",
    filters.source !== "all",
    filters.unreviewed,
    filters.untagged,
    filters.uncategorized,
    filters.type,
    filters.minAmount,
    filters.maxAmount,
  ].some(Boolean)
}

export function resolveLocaleState(
  locale: { timezone?: string | null; currency?: string | null } | undefined
) {
  const timezone = locale?.timezone
  const currency = locale?.currency ?? "USD"
  const isConfigured = Boolean(timezone && locale?.currency)
  return { timezone, currency, isConfigured }
}

const EMPTY_LEDGER_COUNTS = {
  totalCount: 0,
  totalInRangeCount: 0,
  unreviewedInRangeCount: 0,
}

function isLedgerStillLoading(
  isLoading: boolean,
  displayLedger: unknown,
  isError: boolean
): boolean {
  return isLoading || (!displayLedger && !isError)
}

export function deriveLedgerMetrics(
  txQuery: ReturnType<typeof useLedgerFreshnessPolling>["txQuery"],
  displayLedger: ReturnType<typeof useLedgerFreshnessPolling>["displayLedger"],
  activePage: number
) {
  const txData = txQuery.data
  const { totalCount, totalInRangeCount, unreviewedInRangeCount } =
    txData ?? EMPTY_LEDGER_COUNTS
  const { page: effectivePage, totalPages } = deriveEffectivePage({
    requestedPage: activePage,
    totalCount: txQuery.isPlaceholderData ? undefined : txData?.totalCount,
    pageSize: TRANSACTIONS_PAGE_SIZE,
  })
  const isLedgerLoading = isLedgerStillLoading(
    txQuery.isLoading,
    displayLedger,
    txQuery.isError
  )
  const allInRangeReviewed =
    !txQuery.isLoading && totalInRangeCount > 0 && unreviewedInRangeCount === 0
  return {
    txData,
    totalCount,
    totalInRangeCount,
    unreviewedInRangeCount,
    effectivePage,
    totalPages,
    isLedgerLoading,
    allInRangeReviewed,
  }
}

export function useLedgerMutations({
  totalCount,
  effectivePage,
  currentPage,
  clearSelection,
  clearActiveUndo,
  onPageChange,
  onDeleteSettled,
}: {
  totalCount: number
  effectivePage: number
  currentPage: number
  clearSelection: () => void
  clearActiveUndo: () => void
  onPageChange: (page: number) => void
  onDeleteSettled: () => void
}) {
  const queryClient = useQueryClient()

  const markReviewedMutation = useMutation({
    mutationFn: markTransactionsReviewedApi,
    onSuccess: () => {
      clearSelection()
      clearActiveUndo()
      void queryClient.invalidateQueries({ queryKey: ["transactions"] })
      void queryClient.invalidateQueries({ queryKey: ["spending"] })
    },
  })

  const deleteTransactionsMutation = useMutation({
    mutationFn: deleteTransactionsApi,
    onSuccess: (_data, deletedIds) => {
      clearSelection()
      clearActiveUndo()
      const nextTotalCount = Math.max(0, totalCount - deletedIds.length)
      const nextPage = clampPage(
        effectivePage,
        getTotalPages(nextTotalCount, TRANSACTIONS_PAGE_SIZE)
      )
      if (nextPage !== currentPage) {
        onPageChange(nextPage)
      }
      invalidateTransactionRelatedQueries(queryClient)
    },
    onSettled: onDeleteSettled,
  })

  return { markReviewedMutation, deleteTransactionsMutation }
}

export function useSkippedTabQuery({
  enabled,
  skippedPage,
  withoutDraft,
  onSyncPage,
}: {
  enabled: boolean
  skippedPage: number
  withoutDraft: boolean
  onSyncPage: (page: number) => void
}) {
  const skippedQuery = useQuery({
    ...triageSkippedTransactionsQuery(
      skippedPage,
      TRANSACTIONS_PAGE_SIZE,
      withoutDraft
    ),
    placeholderData: keepPreviousData,
    enabled,
  })

  const { page: effectiveSkippedPage, totalPages: skippedTotalPages } =
    deriveEffectivePage({
      requestedPage: skippedPage,
      totalCount: skippedQuery.isPlaceholderData
        ? undefined
        : skippedQuery.data?.totalCount,
      pageSize: TRANSACTIONS_PAGE_SIZE,
    })

  useEffect(() => {
    if (enabled && effectiveSkippedPage !== skippedPage) {
      onSyncPage(effectiveSkippedPage)
    }
  }, [enabled, effectiveSkippedPage, skippedPage, onSyncPage])

  return { skippedQuery, effectiveSkippedPage, skippedTotalPages }
}

export function useTransactionFilterOptions(
  accounts: AccountOption[],
  items: ReturnType<typeof useLedgerFreshnessPolling>["items"],
  selected: { category: string; tag: string; accountId: string }
) {
  const catListQuery = useQuery(categoriesQuery())
  const tagListQuery = useQuery(tagsQuery())

  const categoryIconMap = useMemo(
    () => buildCategoryIconMap(catListQuery.data),
    [catListQuery.data]
  )
  const categoryFilterItems = useMemo(
    () => buildCategoryFilterItems(catListQuery.data, selected.category),
    [catListQuery.data, selected.category]
  )
  const tagFilterItems = useMemo(
    () => buildTagFilterItems(tagListQuery.data, selected.tag),
    [tagListQuery.data, selected.tag]
  )
  const accountFilterItems = useMemo(
    () => buildAccountFilterItems(accounts, selected.accountId, items),
    [accounts, selected.accountId, items]
  )

  return {
    categoryIconMap,
    categoryFilterItems,
    tagFilterItems,
    accountFilterItems,
  }
}

export type TransactionDialogSession<T> = {
  key: number
  transactions: T[]
}

export type MergeDialogSession<T> = TransactionDialogSession<T> & {
  mode: "duplicate" | "combine"
}

// Snapshots the current selection so background refetches cannot mutate an
// open dialog, and bumps a monotonic key so Cancel -> Reopen resets state.
export function createDialogSession<T>(
  previous: { key: number } | null,
  transactions: readonly T[]
): TransactionDialogSession<T> {
  return {
    key: (previous?.key ?? 0) + 1,
    transactions: [...transactions],
  }
}

// Owns the session-key counter across close/reopen cycles. The key is
// the dialog's remount identity, so it must keep increasing after the
// session is dropped on close; deriving it from the (nulled) previous
// session would restart at 1 and could resurrect stale dialog state.
export function createDialogSessionTracker<T>() {
  let lastKey = 0
  const next = (transactions: readonly T[]): TransactionDialogSession<T> => {
    lastKey += 1
    return createDialogSession({ key: lastKey - 1 }, transactions)
  }
  return {
    next,
    nextMerge: (
      mode: "duplicate" | "combine",
      transactions: readonly T[]
    ): MergeDialogSession<T> => ({
      ...next(transactions),
      mode,
    }),
  }
}

export function useTransactionDialogSessions(
  selectedTransactions: TransactionListItem[]
) {
  const [bulkEditSession, setBulkEditSession] =
    useState<TransactionDialogSession<TransactionListItem> | null>(null)
  const [mergeSession, setMergeSession] =
    useState<MergeDialogSession<TransactionListItem> | null>(null)
  const bulkTrackerRef = useRef<ReturnType<
    typeof createDialogSessionTracker<TransactionListItem>
  > | null>(null)
  if (bulkTrackerRef.current === null) {
    bulkTrackerRef.current = createDialogSessionTracker<TransactionListItem>()
  }
  const mergeTrackerRef = useRef<ReturnType<
    typeof createDialogSessionTracker<TransactionListItem>
  > | null>(null)
  if (mergeTrackerRef.current === null) {
    mergeTrackerRef.current = createDialogSessionTracker<TransactionListItem>()
  }
  const openBulkEdit = useCallback(() => {
    setBulkEditSession(bulkTrackerRef.current?.next(selectedTransactions) ?? null)
  }, [selectedTransactions])
  const openMerge = useCallback(
    (mode: "duplicate" | "combine") => {
      setMergeSession(
        mergeTrackerRef.current?.nextMerge(mode, selectedTransactions) ?? null
      )
    },
    [selectedTransactions]
  )
  const closeBulkEdit = useCallback(() => setBulkEditSession(null), [])
  const closeMerge = useCallback(() => setMergeSession(null), [])
  return {
    bulkEditSession,
    mergeSession,
    openBulkEdit,
    openMerge,
    closeBulkEdit,
    closeMerge,
  }
}

export function useLedgerSelection() {
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const clearSelection = useCallback(() => {
    setSelectedIds((prev) => (prev.length === 0 ? prev : []))
  }, [])
  const toggleRow = useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => toggleSelectedId(prev, id, checked))
  }, [])
  const toggleSelectAll = useCallback((ids: string[], checked: boolean) => {
    setSelectedIds((prev) => selectAllIds(prev, ids, checked))
  }, [])
  return { selectedIds, clearSelection, toggleRow, toggleSelectAll }
}

export function useLedgerQueryState(
  timezone: string | null | undefined,
  onRefreshLocale: () => Promise<unknown>
) {
  const [filters, setFilters] = useQueryStates({
    from: parseAsString,
    to: parseAsString,
    range: parseAsStringLiteral(["all"] as const),
    search: parseAsString.withDefault(""),
    category: parseAsString.withDefault(""),
    tag: parseAsString.withDefault(""),
    accountId: parseAsString.withDefault("all"),
    source: parseAsStringLiteral(TRANSACTION_SOURCE_VALUES).withDefault("all"),
    unreviewed: parseAsBoolean.withDefault(false),
    untagged: parseAsBoolean.withDefault(false),
    uncategorized: parseAsBoolean.withDefault(false),
    type: parseAsStringLiteral(["expense", "income", "transfer"] as const),
    minAmount: parseAsString,
    maxAmount: parseAsString,
    tab: parseAsStringLiteral(["transactions", "skipped"] as const).withDefault(
      "transactions"
    ),
    skippedPage: parseAsInteger.withDefault(1),
    page: parseAsInteger.withDefault(1),
  })

  const activePage = Math.max(1, filters.page)
  const isSkippedTab = filters.tab === "skipped"
  const skippedPage = Math.max(1, filters.skippedPage)

  const { isAllDates, isRelativeRange, ledgerParams } = useMemo(
    () =>
      buildLedgerParams({
        from: filters.from,
        to: filters.to,
        range: filters.range,
        search: filters.search,
        category: filters.category,
        tag: filters.tag,
        accountId: filters.accountId,
        source: filters.source,
        unreviewed: filters.unreviewed,
        untagged: filters.untagged,
        uncategorized: filters.uncategorized,
        type: filters.type,
        minAmount: filters.minAmount,
        maxAmount: filters.maxAmount,
      }),
    [
      filters.from,
      filters.to,
      filters.range,
      filters.search,
      filters.category,
      filters.tag,
      filters.accountId,
      filters.source,
      filters.unreviewed,
      filters.untagged,
      filters.uncategorized,
      filters.type,
      filters.minAmount,
      filters.maxAmount,
    ]
  )

  const { txQuery, displayLedger, todayStr, items } = useLedgerFreshnessPolling(
    {
      ledgerParams,
      activePage,
      isSkippedTab,
      isRelativeRange,
      timezone,
      onRefreshLocale,
    }
  )

  const activeRange = {
    from: filters.from ?? todayStr,
    to: filters.to ?? filters.from ?? todayStr,
  }
  const metrics = deriveLedgerMetrics(txQuery, displayLedger, activePage)

  useEffect(() => {
    if (!isSkippedTab && metrics.effectivePage !== activePage) {
      void setFilters({ page: metrics.effectivePage })
    }
  }, [isSkippedTab, metrics.effectivePage, activePage, setFilters])

  const reviewScope = useMemo(
    () =>
      JSON.stringify([
        ledgerParams,
        timezone,
        isSkippedTab,
        isRelativeRange ? todayStr : null,
      ]),
    [ledgerParams, timezone, isSkippedTab, isRelativeRange, todayStr]
  )

  return {
    filters,
    setFilters,
    isSkippedTab,
    skippedPage,
    isAllDates,
    ledgerParams,
    txQuery,
    todayStr,
    items,
    activeRange,
    reviewScope,
    ...metrics,
  }
}
