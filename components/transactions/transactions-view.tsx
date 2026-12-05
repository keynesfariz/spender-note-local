"use client"

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { CheckCircle2Icon, Clock3Icon } from "lucide-react"
import dynamic from "next/dynamic"
import {
  parseAsBoolean,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from "nuqs"
import { useCallback, useEffect, useMemo, useState } from "react"

import { LocaleSetupAlert } from "@/components/locale/locale-setup-alert"
import { PageLayout } from "@/components/PageLayout"
import type { ManualMergeMode } from "@/components/transactions/manual-merge-dialog"
import { TransactionDateNavigation } from "@/components/transactions/transaction-date-navigation"
import {
  preloadAddTransactionDialog,
  TransactionLedgerDialogs,
} from "@/components/transactions/transaction-ledger-dialogs"
import { TransactionList } from "@/components/transactions/transaction-list"
import {
  TransactionListFilters,
  type TransactionSourceFilter,
} from "@/components/transactions/transaction-list-filters"
import type { TransferTarget } from "@/components/transfer/transfer-draft"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useLedgerFreshnessPolling } from "@/hooks/use-ledger-freshness-polling"
import { useTransactionReview } from "@/hooks/use-transaction-review"
import { useTriageVerdict } from "@/hooks/use-triage-verdict"
import { accountOptionsQuery } from "@/lib/api/accounts"
import { categoriesQuery } from "@/lib/api/categories"
import { localeQuery } from "@/lib/api/settings"
import { tagsQuery } from "@/lib/api/tags"
import {
  deleteTransactionsApi,
  invalidateTransactionRelatedQueries,
  markTransactionsReviewedApi,
  TRANSACTIONS_PAGE_SIZE,
} from "@/lib/api/transactions"
import { triageSkippedTransactionsQuery } from "@/lib/api/triage"
import type { AccountOption } from "@/lib/api/types.generated"
import { buildCategoryIconMap } from "@/lib/categories"
import { shiftDateRange, yearMonthToDateRange } from "@/lib/format"
import {
  buildLedgerParams,
  clampPage,
  deriveEffectivePage,
  getTotalPages,
  selectAllIds,
  selectSelectedTransactions,
  toggleSelectedId,
  TRANSACTION_SOURCE_VALUES,
} from "@/lib/transaction-ledger"
import {
  buildAccountFilterItems,
  buildCategoryFilterItems,
  buildTagFilterItems,
} from "@/lib/transaction-list"
import Link from "next/link"

function getErrorMessage(
  isError: boolean,
  error: unknown,
  fallback: string
): string | null {
  if (!isError) return null
  return error instanceof Error ? error.message : fallback
}

const SkippedTransactionsList = dynamic(
  () =>
    import("@/components/transactions/skipped-transactions-list").then(
      (mod) => mod.SkippedTransactionsList
    ),
  { loading: () => <Skeleton className="h-48 w-full" /> }
)

function preloadSkippedTransactionsList() {
  void import("@/components/transactions/skipped-transactions-list").catch(
    () => {}
  )
}

const EMPTY_ACCOUNTS: AccountOption[] = []

export function TransactionsView() {
  const queryClient = useQueryClient()
  const settingsDataQuery = useQuery(localeQuery())
  const accountsListQuery = useQuery(accountOptionsQuery())
  const catListQuery = useQuery(categoriesQuery())
  const tagListQuery = useQuery(tagsQuery())
  const accounts = accountsListQuery.data ?? EMPTY_ACCOUNTS

  const timezone = settingsDataQuery.data?.timezone
  const currency = settingsDataQuery.data?.currency ?? "USD"
  const isConfigured = Boolean(
    settingsDataQuery.data?.timezone && settingsDataQuery.data?.currency
  )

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
    tab: parseAsStringLiteral(["transactions", "skipped"] as const).withDefault(
      "transactions"
    ),
    skippedPage: parseAsInteger.withDefault(1),
    page: parseAsInteger.withDefault(1),
  })

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [searchResetKey, setSearchResetKey] = useState(0)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [mergeMode, setMergeMode] = useState<ManualMergeMode | null>(null)

  const clearSelection = useCallback(() => {
    setSelectedIds((prev) => (prev.length === 0 ? prev : []))
  }, [])
  const toggleRow = useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => toggleSelectedId(prev, id, checked))
  }, [])
  const toggleSelectAll = useCallback((ids: string[], checked: boolean) => {
    setSelectedIds((prev) => selectAllIds(prev, ids, checked))
  }, [])
  const bumpSearchResetKey = useCallback(() => {
    setSearchResetKey((prev) => prev + 1)
  }, [])

  const [transferTargets, setTransferTargets] = useState<TransferTarget[]>([])
  const [withoutDraft, setWithoutDraft] = useState(false)
  const [addDialogOpen, setAddDialogOpen] = useState(false)

  const {
    triageError,
    undoError,
    pendingVerdict,
    activeUndo,
    isVerdictPending,
    isUndoing,
    clearActiveUndo,
    applyVerdict,
    undoVerdict,
  } = useTriageVerdict()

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
    ]
  )

  const refreshLocaleQuery = settingsDataQuery.refetch
  const handleRefreshLocale = useCallback(
    () => refreshLocaleQuery({ cancelRefetch: false }),
    [refreshLocaleQuery]
  )

  const { txQuery, displayLedger, todayStr, items } = useLedgerFreshnessPolling(
    {
      ledgerParams,
      activePage,
      isSkippedTab,
      isRelativeRange,
      timezone,
      onRefreshLocale: handleRefreshLocale,
    }
  )

  const activeRange = {
    from: filters.from ?? todayStr,
    to: filters.to ?? filters.from ?? todayStr,
  }

  const skippedQuery = useQuery({
    ...triageSkippedTransactionsQuery(
      skippedPage,
      TRANSACTIONS_PAGE_SIZE,
      withoutDraft
    ),
    placeholderData: keepPreviousData,
    enabled: isSkippedTab,
  })
  const pendingCount = isSkippedTab
    ? skippedQuery.data?.totalCount
    : txQuery.data?.totalGhostCount
  const { page: effectiveSkippedPage, totalPages: skippedTotalPages } =
    deriveEffectivePage({
      requestedPage: skippedPage,
      totalCount: skippedQuery.isPlaceholderData
        ? undefined
        : skippedQuery.data?.totalCount,
      pageSize: TRANSACTIONS_PAGE_SIZE,
    })

  const totalCount = txQuery.data?.totalCount ?? 0
  const totalInRangeCount = txQuery.data?.totalInRangeCount ?? 0
  const unreviewedInRangeCount = txQuery.data?.unreviewedInRangeCount ?? 0
  const { page: effectivePage, totalPages } = deriveEffectivePage({
    requestedPage: activePage,
    totalCount: txQuery.isPlaceholderData
      ? undefined
      : txQuery.data?.totalCount,
    pageSize: TRANSACTIONS_PAGE_SIZE,
  })

  useEffect(() => {
    if (!isSkippedTab && effectivePage !== activePage) {
      void setFilters({ page: effectivePage })
    }
  }, [isSkippedTab, effectivePage, activePage, setFilters])

  useEffect(() => {
    if (isSkippedTab && effectiveSkippedPage !== skippedPage) {
      void setFilters({ skippedPage: effectiveSkippedPage })
    }
  }, [isSkippedTab, effectiveSkippedPage, skippedPage, setFilters])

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
      if (nextPage !== filters.page) {
        void setFilters({ page: nextPage })
      }
      invalidateTransactionRelatedQueries(queryClient)
    },
    onSettled: () => {
      setDeleteDialogOpen(false)
    },
  })

  const updateFilters = (patch: Parameters<typeof setFilters>[0]) => {
    void setFilters({ ...patch, page: 1 })
    clearSelection()
    deleteTransactionsMutation.reset()
  }

  const updateRange = (next: { from: string; to: string }) => {
    updateFilters({ range: null, from: next.from, to: next.to })
  }

  const handleToggleAllDates = () => {
    updateFilters({
      range: isAllDates ? null : "all",
      from: null,
      to: null,
    })
  }

  const handleShiftRange = (direction: -1 | 1) => {
    updateRange(shiftDateRange(activeRange.from, activeRange.to, direction))
  }

  const handleSearchChange = (value: string) => updateFilters({ search: value })

  const handleCategoryChange = (value: string) =>
    updateFilters({ category: value })

  const handleTagChange = (value: string) => updateFilters({ tag: value })

  const handleAccountIdChange = (value: string) =>
    updateFilters({ accountId: value })

  const handleSourceChange = (value: TransactionSourceFilter) =>
    updateFilters({ source: value })

  const handleUnreviewedOnlyChange = (value: boolean) =>
    updateFilters({ unreviewed: value })

  const handleResetFilters = () => {
    bumpSearchResetKey()
    updateFilters({
      search: null,
      category: null,
      tag: null,
      accountId: null,
      source: null,
      unreviewed: null,
    })
  }

  const handlePageChange = (nextPage: number) => {
    void setFilters({ page: clampPage(nextPage, totalPages) })
    clearSelection()
    deleteTransactionsMutation.reset()
  }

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

  const review = useTransactionReview({
    params: ledgerParams,
    scope: reviewScope,
  })

  const resetDelete = deleteTransactionsMutation.reset
  const selectedTransactions = useMemo(
    () => selectSelectedTransactions(items, selectedIds),
    [items, selectedIds]
  )

  const allInRangeReviewed =
    !txQuery.isLoading && totalInRangeCount > 0 && unreviewedInRangeCount === 0

  const categoryIconMap = useMemo(
    () => buildCategoryIconMap(catListQuery.data),
    [catListQuery.data]
  )
  const categoryFilterItems = useMemo(
    () => buildCategoryFilterItems(catListQuery.data, filters.category),
    [catListQuery.data, filters.category]
  )
  const tagFilterItems = useMemo(
    () => buildTagFilterItems(tagListQuery.data, filters.tag),
    [tagListQuery.data, filters.tag]
  )
  const accountFilterItems = useMemo(
    () => buildAccountFilterItems(accounts, filters.accountId, items),
    [accounts, filters.accountId, items]
  )
  const hasActiveFilters = Boolean(
    filters.search ||
    filters.category ||
    filters.tag ||
    filters.accountId !== "all" ||
    filters.source !== "all" ||
    filters.unreviewed
  )

  return (
    <PageLayout
      title="Transactions"
      subtitle="Review daily spending, merge duplicate emails, or combine related charges."
      actions={
        isConfigured ? (
          <>
            <Link
              href="/import"
              className={buttonVariants({
                variant: "secondary",
                size: "sm",
              })}
            >
              Manual Import
            </Link>
            <Button
              type="button"
              size="sm"
              onPointerEnter={preloadAddTransactionDialog}
              onFocus={preloadAddTransactionDialog}
              onClick={() => setAddDialogOpen(true)}
            >
              Add transaction
            </Button>
          </>
        ) : null
      }
    >
      {settingsDataQuery.isPending ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : !isConfigured ? (
        <LocaleSetupAlert>
          Configure your country and currency in Settings to review and manage
          transactions.
        </LocaleSetupAlert>
      ) : (
        <Tabs
          className="transaction-view-tabs"
          value={filters.tab}
          onValueChange={(value) => {
            if (value === "transactions" || value === "skipped") {
              void setFilters({ tab: value })
            }
          }}
        >
          <TabsList
            variant="line"
            className="max-w-full overflow-x-auto pb-1.5"
            aria-label="Transaction views"
            activateOnFocus={false}
          >
            <TabsTrigger value="transactions">Transactions</TabsTrigger>
            <TabsTrigger
              value="skipped"
              onPointerEnter={preloadSkippedTransactionsList}
              onFocus={preloadSkippedTransactionsList}
            >
              Skipped
              {pendingCount !== undefined && (
                <Badge variant="secondary" className="tabular-nums">
                  {pendingCount}
                  <span className="sr-only"> awaiting triage</span>
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="transactions" className="space-y-4">
            <TransactionDateNavigation
              isAllDates={isAllDates}
              handleShiftRange={handleShiftRange}
              activeRange={activeRange}
              updateRange={updateRange}
              handleToggleAllDates={handleToggleAllDates}
            />

            <TransactionList
              data={{
                transactions: items,
                accounts,
                timezone,
                isLoading:
                  txQuery.isLoading || (!displayLedger && !txQuery.isError),
                errorMessage: getErrorMessage(
                  txQuery.isError,
                  txQuery.error,
                  "Failed to load transactions."
                ),
                onRetry: () => void txQuery.refetch(),
              }}
              filters={
                <TransactionListFilters
                  values={{
                    search: filters.search,
                    searchResetKey,
                    category: filters.category,
                    tag: filters.tag,
                    accountId: filters.accountId,
                    source: filters.source,
                    unreviewedOnly: filters.unreviewed,
                  }}
                  options={{
                    categoryFilterItems,
                    tagFilterItems,
                    accountFilterItems,
                    categoryIconMap,
                  }}
                  actions={{
                    onSearchChange: handleSearchChange,
                    onCategoryChange: handleCategoryChange,
                    onTagChange: handleTagChange,
                    onAccountIdChange: handleAccountIdChange,
                    onSourceChange: handleSourceChange,
                    onResetFilters: handleResetFilters,
                  }}
                />
              }
              toolbarEnd={
                <Button
                  type="button"
                  variant={filters.unreviewed ? "secondary" : "ghost"}
                  aria-pressed={filters.unreviewed}
                  onClick={() =>
                    handleUnreviewedOnlyChange(!filters.unreviewed)
                  }
                >
                  {allInRangeReviewed ? (
                    <>
                      <CheckCircle2Icon
                        className="size-3.5 text-primary"
                        aria-hidden="true"
                      />
                      <span>All reviewed</span>
                    </>
                  ) : unreviewedInRangeCount > 0 ? (
                    <>
                      <Clock3Icon
                        className="size-3.5 text-credit-foreground"
                        aria-hidden="true"
                      />
                      <span>{unreviewedInRangeCount} need review</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">Needs review</span>
                  )}
                </Button>
              }
              emptyActions={
                <>
                  {!isAllDates && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const range = yearMonthToDateRange(todayStr.slice(0, 7))
                        if (range) updateRange(range)
                      }}
                    >
                      View this month
                    </Button>
                  )}
                  {!isAllDates && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleToggleAllDates}
                    >
                      Show all dates
                    </Button>
                  )}
                  {hasActiveFilters && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleResetFilters}
                    >
                      Reset filters
                    </Button>
                  )}
                </>
              }
              pagination={{
                page: effectivePage,
                pageSize: TRANSACTIONS_PAGE_SIZE,
                totalCount,
                onPageChange: handlePageChange,
              }}
              selection={{
                selectedTransactions,
                deleteDialogOpen,
                onDeleteDialogOpenChange: setDeleteDialogOpen,
                onToggleRow: toggleRow,
                onToggleSelectAll: toggleSelectAll,
                onOpenMerge: setMergeMode,
              }}
              actions={{
                onSelectTransaction: review.open,
                onMarkAsTransfer: (selected) =>
                  setTransferTargets(
                    selected.map((transaction) => ({
                      transaction,
                      title: transaction.remark,
                    }))
                  ),
                onMarkReviewed: markReviewedMutation.mutate,
                isMarkingReviewed: markReviewedMutation.isPending,
                reviewErrorMessage: getErrorMessage(
                  markReviewedMutation.isError,
                  markReviewedMutation.error,
                  "Failed to mark transactions reviewed."
                ),
                onDeleteSelected: (ids) =>
                  deleteTransactionsMutation.mutate(ids),
                isDeleting: deleteTransactionsMutation.isPending,
                deleteErrorMessage: getErrorMessage(
                  deleteTransactionsMutation.isError,
                  deleteTransactionsMutation.error,
                  "Failed to delete transactions."
                ),
                onResetDeleteError: resetDelete,
              }}
            />
          </TabsContent>

          <TabsContent value="skipped">
            {isSkippedTab && (
              <SkippedTransactionsList
                data={{
                  rows: skippedQuery.data?.items ?? [],
                  timezone,
                  isLoading:
                    skippedQuery.isPending || skippedQuery.isPlaceholderData,
                  errorMessage: getErrorMessage(
                    skippedQuery.isError,
                    skippedQuery.error,
                    "Failed to load skipped emails."
                  ),
                }}
                triage={{
                  withoutDraft,
                  triageError,
                  pendingTriageVerdict: pendingVerdict,
                  isUndoing,
                }}
                pagination={{
                  page: effectiveSkippedPage,
                  totalPages: skippedTotalPages,
                  onPageChange: (page) =>
                    void setFilters({
                      skippedPage: clampPage(page, skippedTotalPages),
                    }),
                }}
                actions={{
                  onWithoutDraftChange: (value) => {
                    setWithoutDraft(value)
                    void setFilters({ skippedPage: 1 })
                  },
                  onCardPayment: (row) =>
                    setTransferTargets([
                      {
                        title: row.subject || row.sender_email,
                        skippedEmailId: row.email_id,
                        amountMinor: row.amount_minor,
                        currency: row.currency,
                        occurredAtUtc: row.occurred_at_utc,
                        cardPayment: true,
                      },
                    ]),
                  onTriageVerdict: (emailId, action) =>
                    applyVerdict({ emailId, action }),
                  onRetry: () => void skippedQuery.refetch(),
                }}
              />
            )}
          </TabsContent>
        </Tabs>
      )}

      <TransactionLedgerDialogs
        accounts={accountsListQuery.data ?? EMPTY_ACCOUNTS}
        currency={currency}
        timezone={timezone}
        addDialogOpen={addDialogOpen}
        onAddDialogOpenChange={setAddDialogOpen}
        transferTargets={transferTargets}
        onCloseTransfer={() => setTransferTargets([])}
        mergeMode={mergeMode}
        onCloseMerge={() => setMergeMode(null)}
        selectedTransactions={selectedTransactions}
        onClearSelection={clearSelection}
        review={review}
        activeUndo={activeUndo}
        isUndoing={isUndoing}
        isVerdictPending={isVerdictPending}
        undoError={undoError}
        onUndoVerdict={(undoPayload) => undoVerdict({ undoPayload })}
        onClearActiveUndo={clearActiveUndo}
      />
    </PageLayout>
  )
}
