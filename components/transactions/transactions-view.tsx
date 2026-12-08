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

function hasActiveTransactionFilters(filters: {
  search: string
  category: string
  tag: string
  accountId: string
  source: TransactionSourceFilter
  unreviewed: boolean
}): boolean {
  return Boolean(
    filters.search ||
      filters.category ||
      filters.tag ||
      filters.accountId !== "all" ||
      filters.source !== "all" ||
      filters.unreviewed
  )
}

function ReviewStatusToggleButton({
  unreviewedOnly,
  allInRangeReviewed,
  unreviewedInRangeCount,
  onToggle,
}: {
  unreviewedOnly: boolean
  allInRangeReviewed: boolean
  unreviewedInRangeCount: number
  onToggle: () => void
}) {
  return (
    <Button
      type="button"
      variant={unreviewedOnly ? "secondary" : "ghost"}
      aria-pressed={unreviewedOnly}
      onClick={onToggle}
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
  )
}

function EmptyLedgerActions({
  isAllDates,
  hasActiveFilters,
  todayStr,
  onSelectRange,
  onToggleAllDates,
  onResetFilters,
}: {
  isAllDates: boolean
  hasActiveFilters: boolean
  todayStr: string
  onSelectRange: (range: { from: string; to: string }) => void
  onToggleAllDates: () => void
  onResetFilters: () => void
}) {
  return (
    <>
      {!isAllDates && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const range = yearMonthToDateRange(todayStr.slice(0, 7))
            if (range) onSelectRange(range)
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
          onClick={onToggleAllDates}
        >
          Show all dates
        </Button>
      )}
      {hasActiveFilters && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onResetFilters}
        >
          Reset filters
        </Button>
      )}
    </>
  )
}

function TransactionsPageActions({
  onOpenAddDialog,
}: {
  onOpenAddDialog: () => void
}) {
  return (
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
        onClick={onOpenAddDialog}
      >
        Add transaction
      </Button>
    </>
  )
}

function TransactionsViewContent({
  isPending,
  isConfigured,
  accounts,
  currency,
  timezone,
  addDialogOpen,
  onAddDialogOpenChange,
  onRefreshLocale,
}: {
  isPending: boolean
  isConfigured: boolean
  accounts: AccountOption[]
  currency: string
  timezone: string | null | undefined
  addDialogOpen: boolean
  onAddDialogOpenChange: (open: boolean) => void
  onRefreshLocale: () => Promise<unknown>
}) {
  if (isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (!isConfigured) {
    return (
      <LocaleSetupAlert>
        Configure your country and currency in Settings to review and manage
        transactions.
      </LocaleSetupAlert>
    )
  }

  return (
    <ConfiguredTransactionsView
      accounts={accounts}
      currency={currency}
      timezone={timezone}
      addDialogOpen={addDialogOpen}
      onAddDialogOpenChange={onAddDialogOpenChange}
      onRefreshLocale={onRefreshLocale}
    />
  )
}

export function TransactionsView() {
  const settingsDataQuery = useQuery(localeQuery())
  const accountsListQuery = useQuery(accountOptionsQuery())
  const [addDialogOpen, setAddDialogOpen] = useState(false)

  const locale = settingsDataQuery.data
  const timezone = locale?.timezone
  const currency = locale?.currency ?? "USD"
  const isConfigured = Boolean(timezone && locale?.currency)

  const refreshLocaleQuery = settingsDataQuery.refetch
  const handleRefreshLocale = useCallback(
    () => refreshLocaleQuery({ cancelRefetch: false }),
    [refreshLocaleQuery]
  )

  return (
    <PageLayout
      title="Transactions"
      subtitle="Review daily spending, merge duplicate emails, or combine related charges."
      actions={
        isConfigured ? (
          <TransactionsPageActions
            onOpenAddDialog={() => setAddDialogOpen(true)}
          />
        ) : null
      }
    >
      <TransactionsViewContent
        isPending={settingsDataQuery.isPending}
        isConfigured={isConfigured}
        accounts={accountsListQuery.data ?? EMPTY_ACCOUNTS}
        currency={currency}
        timezone={timezone}
        addDialogOpen={addDialogOpen}
        onAddDialogOpenChange={setAddDialogOpen}
        onRefreshLocale={handleRefreshLocale}
      />
    </PageLayout>
  )
}

function useLedgerMutations({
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

function useSkippedTabQuery({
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

function useTransactionFilterOptions(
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

function SkippedTabPanel({
  skippedQuery,
  timezone,
  withoutDraft,
  triage,
  effectiveSkippedPage,
  skippedTotalPages,
  onSyncSkippedPage,
  onWithoutDraftChange,
  onCardPayment,
}: {
  skippedQuery: ReturnType<typeof useSkippedTabQuery>["skippedQuery"]
  timezone: string | null | undefined
  withoutDraft: boolean
  triage: ReturnType<typeof useTriageVerdict>
  effectiveSkippedPage: number
  skippedTotalPages: number
  onSyncSkippedPage: (page: number) => void
  onWithoutDraftChange: (value: boolean) => void
  onCardPayment: (targets: TransferTarget[]) => void
}) {
  return (
    <SkippedTransactionsList
      data={{
        rows: skippedQuery.data?.items ?? [],
        timezone,
        isLoading: skippedQuery.isPending || skippedQuery.isPlaceholderData,
        errorMessage: getErrorMessage(
          skippedQuery.isError,
          skippedQuery.error,
          "Failed to load skipped emails."
        ),
      }}
      triage={{
        withoutDraft,
        triageError: triage.triageError,
        pendingTriageVerdict: triage.pendingVerdict,
        isUndoing: triage.isUndoing,
      }}
      pagination={{
        page: effectiveSkippedPage,
        totalPages: skippedTotalPages,
        onPageChange: (page) =>
          onSyncSkippedPage(clampPage(page, skippedTotalPages)),
      }}
      actions={{
        onWithoutDraftChange: (value) => {
          onWithoutDraftChange(value)
          onSyncSkippedPage(1)
        },
        onCardPayment: (row) =>
          onCardPayment([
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
          triage.applyVerdict({ emailId, action }),
        onRetry: () => void skippedQuery.refetch(),
      }}
    />
  )
}

function useLedgerSelection() {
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

const EMPTY_LEDGER_COUNTS = {
  totalCount: 0,
  totalInRangeCount: 0,
  unreviewedInRangeCount: 0,
}

function deriveLedgerMetrics(
  txQuery: ReturnType<typeof useLedgerFreshnessPolling>["txQuery"],
  displayLedger: ReturnType<typeof useLedgerFreshnessPolling>["displayLedger"],
  activePage: number
) {
  const txData = txQuery.data
  const { totalCount, totalInRangeCount, unreviewedInRangeCount } =
    txData ?? EMPTY_LEDGER_COUNTS
  const { page: effectivePage, totalPages } = deriveEffectivePage({
    requestedPage: activePage,
    totalCount: txQuery.isPlaceholderData ? undefined : totalCount,
    pageSize: TRANSACTIONS_PAGE_SIZE,
  })
  const isLedgerLoading =
    txQuery.isLoading || (!displayLedger && !txQuery.isError)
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

function useLedgerQueryState(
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

function ConfiguredTransactionsView({
  accounts,
  currency,
  timezone,
  addDialogOpen,
  onAddDialogOpenChange,
  onRefreshLocale,
}: {
  accounts: AccountOption[]
  currency: string
  timezone: string | null | undefined
  addDialogOpen: boolean
  onAddDialogOpenChange: (open: boolean) => void
  onRefreshLocale: () => Promise<unknown>
}) {
  const {
    filters,
    setFilters,
    isSkippedTab,
    skippedPage,
    isAllDates,
    ledgerParams,
    txQuery,
    txData,
    todayStr,
    items,
    activeRange,
    totalCount,
    unreviewedInRangeCount,
    effectivePage,
    totalPages,
    reviewScope,
    isLedgerLoading,
    allInRangeReviewed,
  } = useLedgerQueryState(timezone, onRefreshLocale)

  const { selectedIds, clearSelection, toggleRow, toggleSelectAll } =
    useLedgerSelection()
  const [searchResetKey, setSearchResetKey] = useState(0)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [mergeMode, setMergeMode] = useState<ManualMergeMode | null>(null)
  const [transferTargets, setTransferTargets] = useState<TransferTarget[]>([])
  const [withoutDraft, setWithoutDraft] = useState(false)

  const triage = useTriageVerdict()
  const syncSkippedPage = useCallback(
    (nextPage: number) => {
      void setFilters({ skippedPage: nextPage })
    },
    [setFilters]
  )
  const { skippedQuery, effectiveSkippedPage, skippedTotalPages } =
    useSkippedTabQuery({
      enabled: isSkippedTab,
      skippedPage,
      withoutDraft,
      onSyncPage: syncSkippedPage,
    })

  const pendingCount = isSkippedTab
    ? skippedQuery.data?.totalCount
    : txData?.totalGhostCount

  const { markReviewedMutation, deleteTransactionsMutation } =
    useLedgerMutations({
      totalCount,
      effectivePage,
      currentPage: filters.page,
      clearSelection,
      clearActiveUndo: triage.clearActiveUndo,
      onPageChange: (page) => void setFilters({ page }),
      onDeleteSettled: () => setDeleteDialogOpen(false),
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

  const handleResetFilters = () => {
    setSearchResetKey((prev) => prev + 1)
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

  const review = useTransactionReview({
    params: ledgerParams,
    scope: reviewScope,
  })

  const selectedTransactions = useMemo(
    () => selectSelectedTransactions(items, selectedIds),
    [items, selectedIds]
  )
  const filterOptions = useTransactionFilterOptions(accounts, items, filters)

  return (
    <>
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
            handleShiftRange={(direction) =>
              updateRange(
                shiftDateRange(activeRange.from, activeRange.to, direction)
              )
            }
            activeRange={activeRange}
            updateRange={updateRange}
            handleToggleAllDates={handleToggleAllDates}
          />

          <TransactionList
            data={{
              transactions: items,
              accounts,
              timezone,
              isLoading: isLedgerLoading,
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
                options={filterOptions}
                actions={{
                  onSearchChange: (search) => updateFilters({ search }),
                  onCategoryChange: (category) => updateFilters({ category }),
                  onTagChange: (tag) => updateFilters({ tag }),
                  onAccountIdChange: (accountId) =>
                    updateFilters({ accountId }),
                  onSourceChange: (source) => updateFilters({ source }),
                  onResetFilters: handleResetFilters,
                }}
              />
            }
            toolbarEnd={
              <ReviewStatusToggleButton
                unreviewedOnly={filters.unreviewed}
                allInRangeReviewed={allInRangeReviewed}
                unreviewedInRangeCount={unreviewedInRangeCount}
                onToggle={() =>
                  updateFilters({ unreviewed: !filters.unreviewed })
                }
              />
            }
            emptyActions={
              <EmptyLedgerActions
                isAllDates={isAllDates}
                hasActiveFilters={hasActiveTransactionFilters(filters)}
                todayStr={todayStr}
                onSelectRange={updateRange}
                onToggleAllDates={handleToggleAllDates}
                onResetFilters={handleResetFilters}
              />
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
              onDeleteSelected: (ids) => deleteTransactionsMutation.mutate(ids),
              isDeleting: deleteTransactionsMutation.isPending,
              deleteErrorMessage: getErrorMessage(
                deleteTransactionsMutation.isError,
                deleteTransactionsMutation.error,
                "Failed to delete transactions."
              ),
              onResetDeleteError: deleteTransactionsMutation.reset,
            }}
          />
        </TabsContent>

        <TabsContent value="skipped">
          {isSkippedTab && (
            <SkippedTabPanel
              skippedQuery={skippedQuery}
              timezone={timezone}
              withoutDraft={withoutDraft}
              triage={triage}
              effectiveSkippedPage={effectiveSkippedPage}
              skippedTotalPages={skippedTotalPages}
              onSyncSkippedPage={syncSkippedPage}
              onWithoutDraftChange={setWithoutDraft}
              onCardPayment={setTransferTargets}
            />
          )}
        </TabsContent>
      </Tabs>

      <TransactionLedgerDialogs
        accounts={accounts}
        currency={currency}
        timezone={timezone}
        addDialogOpen={addDialogOpen}
        onAddDialogOpenChange={onAddDialogOpenChange}
        transferTargets={transferTargets}
        onCloseTransfer={() => setTransferTargets([])}
        mergeMode={mergeMode}
        onCloseMerge={() => setMergeMode(null)}
        selectedTransactions={selectedTransactions}
        onClearSelection={clearSelection}
        review={review}
        activeUndo={triage.activeUndo}
        isUndoing={triage.isUndoing}
        isVerdictPending={triage.isVerdictPending}
        undoError={triage.undoError}
        onUndoVerdict={(undoPayload) => triage.undoVerdict({ undoPayload })}
        onClearActiveUndo={triage.clearActiveUndo}
      />
    </>
  )
}
