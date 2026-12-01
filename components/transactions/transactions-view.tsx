"use client"

import { TransactionDateNavigation } from "./transaction-date-navigation"
import { useHasOpened } from "@/hooks/use-has-opened"
import { useTransactionReview } from "@/hooks/use-transaction-review"
import { useTriageVerdict } from "@/hooks/use-triage-verdict"
import {
  keepPreviousData,
  type QueryState,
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
import type { ManualMergeMode } from "@/components/transactions/manual-merge-dialog"
import { PageLayout } from "@/components/PageLayout"
import { TransactionList } from "@/components/transactions/transaction-list"
import { type TransactionSourceFilter } from "./transaction-list-filters"
import type { TransferTarget } from "@/components/transfer/transfer-draft"
import { TriageUndoToast } from "@/components/transactions/triage-undo-toast"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { accountOptionsQuery } from "@/lib/api/accounts"
import { localeQuery } from "@/lib/api/settings"
import {
  deleteTransactionsApi,
  invalidateTransactionRelatedQueries,
  markTransactionsReviewedApi,
  TRANSACTIONS_PAGE_SIZE,
  transactionsQuery,
} from "@/lib/api/transactions"
import { triageSkippedTransactionsQuery } from "@/lib/api/triage"
import {
  type AccountOption,
  type PaginatedTransactionsResponse,
  type TransactionListItem,
} from "@/lib/api/types.generated"
import { getTodayDateString, shiftDateRange } from "@/lib/format"
import {
  buildLedgerParams,
  getLedgerFreshness,
  getRelativeLedgerRefetchInterval,
  TRANSACTION_SOURCE_VALUES,
} from "@/lib/transaction-ledger"

function getErrorMessage(
  isError: boolean,
  error: unknown,
  fallback: string
): string | null {
  if (!isError) return null
  return error instanceof Error ? error.message : fallback
}

const TransferFormDialog = dynamic(() =>
  import("@/components/transfer/transfer-form-dialog").then(
    (mod) => mod.TransferFormDialog
  )
)

const AddTransactionDialog = dynamic(() =>
  import("@/components/transactions/add-transaction-dialog").then(
    (mod) => mod.AddTransactionDialog
  )
)
const ManualMergeDialog = dynamic(() =>
  import("@/components/transactions/manual-merge-dialog").then(
    (mod) => mod.ManualMergeDialog
  )
)
const TransactionInspectorDrawer = dynamic(() =>
  import("@/components/transactions/transaction-inspector-drawer").then(
    (mod) => mod.TransactionInspectorDrawer
  )
)
const SkippedTransactionsList = dynamic(
  () =>
    import("@/components/transactions/skipped-transactions-list").then(
      (mod) => mod.SkippedTransactionsList
    ),
  { loading: () => <Skeleton className="h-48 w-full" /> }
)

function preloadAddTransactionDialog() {
  void import("@/components/transactions/add-transaction-dialog").catch(
    () => {}
  )
}

function preloadSkippedTransactionsList() {
  void import("@/components/transactions/skipped-transactions-list").catch(
    () => {}
  )
}

const EMPTY_ACCOUNTS: AccountOption[] = []
const EMPTY_TRANSACTIONS: TransactionListItem[] = []

function relativeLedgerRefetchInterval({
  state,
}: {
  state: Pick<QueryState<PaginatedTransactionsResponse>, "data" | "status">
}) {
  return getRelativeLedgerRefetchInterval(
    state.data?.ledger?.nextDayUtc,
    state.status
  )
}

export function TransactionsView() {
  const queryClient = useQueryClient()
  const [mountedAt] = useState(() => Date.now())
  const settingsDataQuery = useQuery(localeQuery())
  const accountsListQuery = useQuery(accountOptionsQuery())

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
  const [searchResetKey, setSearchResetKey] = useState(0)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [transferTargets, setTransferTargets] = useState<TransferTarget[]>([])
  const [withoutDraft, setWithoutDraft] = useState(false)
  const [mergeMode, setMergeMode] = useState<ManualMergeMode | null>(null)
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const hasOpenedAddDialog = useHasOpened(addDialogOpen)
  const hasOpenedMergeDialog = useHasOpened(mergeMode !== null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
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
  const txQuery = useQuery({
    ...transactionsQuery({ ...ledgerParams, page: activePage }),
    enabled: !isSkippedTab,
    refetchInterval: isRelativeRange ? relativeLedgerRefetchInterval : false,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: isRelativeRange,
  })

  const ledger = txQuery.data?.ledger
  const { ledgerExpired, localeMismatch, displayLedger } = getLedgerFreshness({
    isRelativeRange,
    ledger,
    mountedAt,
    timezone,
  })
  const todayStr =
    (displayLedger && ledger?.today) || getTodayDateString(timezone)
  const activeRange = {
    from: filters.from ?? todayStr,
    to: filters.to ?? filters.from ?? todayStr,
  }
  const refreshLedger = txQuery.refetch
  const refreshLocale = settingsDataQuery.refetch
  useEffect(() => {
    if (!isSkippedTab && (ledgerExpired || localeMismatch)) void refreshLedger()
    if (localeMismatch) void refreshLocale({ cancelRefetch: false })
  }, [
    isSkippedTab,
    ledgerExpired,
    localeMismatch,
    refreshLedger,
    refreshLocale,
  ])

  const items = displayLedger
    ? (txQuery.data?.items ?? EMPTY_TRANSACTIONS)
    : EMPTY_TRANSACTIONS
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
  const skippedTotalPages = Math.max(
    1,
    Math.ceil((skippedQuery.data?.totalCount ?? 0) / TRANSACTIONS_PAGE_SIZE)
  )
  const skippedPageOutOfRange =
    isConfigured &&
    isSkippedTab &&
    skippedQuery.isSuccess &&
    !skippedQuery.isPlaceholderData &&
    !skippedQuery.isFetching &&
    skippedPage > skippedTotalPages

  const totalCount = txQuery.data?.totalCount ?? 0
  const totalInRangeCount = txQuery.data?.totalInRangeCount ?? 0
  const unreviewedInRangeCount = txQuery.data?.unreviewedInRangeCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / TRANSACTIONS_PAGE_SIZE))

  const clearSelection = () => {
    setSelectedIds((prev) => (prev.length === 0 ? prev : []))
  }

  const pageOutOfRange =
    isConfigured &&
    ledger?.configured &&
    displayLedger &&
    !isSkippedTab &&
    txQuery.isSuccess &&
    !txQuery.isFetching &&
    activePage > totalPages
  useEffect(() => {
    if (pageOutOfRange) {
      void setFilters({ page: totalPages })
    }
  }, [pageOutOfRange, totalPages, setFilters])

  useEffect(() => {
    if (skippedPageOutOfRange) {
      void setFilters({ skippedPage: skippedTotalPages })
    }
  }, [skippedPageOutOfRange, skippedTotalPages, setFilters])

  const [previousItems, setPreviousItems] = useState(items)
  if (previousItems !== items) {
    setPreviousItems(items)
    if (selectedIds.length > 0) {
      const visibleIds = new Set(items.map((tx) => tx.id))
      const visibleSelection = selectedIds.filter((id) => visibleIds.has(id))
      if (visibleSelection.length !== selectedIds.length) {
        setSelectedIds(visibleSelection)
      }
    }
  }
  if (pageOutOfRange && selectedIds.length > 0) {
    setSelectedIds([])
  }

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
    onSuccess: () => {
      clearSelection()
      clearActiveUndo()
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

  const handleSearchChange = (value: string) =>
    updateFilters({ search: value })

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
    setSearchResetKey((key) => key + 1)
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
    void setFilters({ page: Math.max(1, nextPage) })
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
    page: displayLedger && !isSkippedTab ? txQuery.data : undefined,
    isRelativeRange,
    scope: reviewScope,
    onPageChange: handlePageChange,
  })
  const hasOpenedInspector = useHasOpened(review.transactionId !== null)

  const resetDelete = deleteTransactionsMutation.reset
  const handleToggleRow = useCallback(
    (id: string, checked: boolean) => {
      resetDelete()
      setSelectedIds((prev) => {
        if (checked) {
          return prev.includes(id) ? prev : [...prev, id]
        }
        return prev.filter((existing) => existing !== id)
      })
    },
    [resetDelete]
  )

  const handleToggleSelectAllPage = (checked: boolean) => {
    deleteTransactionsMutation.reset()
    if (checked) {
      setSelectedIds(items.map((tx) => tx.id))
    } else {
      setSelectedIds([])
    }
  }

  const selectedTransactions = useMemo(() => {
    if (selectedIds.length === 0) return EMPTY_TRANSACTIONS
    const selectedSet = new Set(selectedIds)
    return items.filter((tx) => selectedSet.has(tx.id))
  }, [items, selectedIds])

  const allInRangeReviewed =
    !txQuery.isLoading && totalInRangeCount > 0 && unreviewedInRangeCount === 0
  const allOnPageReviewedButMoreUnreviewed =
    !txQuery.isLoading &&
    items.length > 0 &&
    items.every((tx) => tx.reviewed === 1) &&
    unreviewedInRangeCount > 0

  return (
    <PageLayout
      title="Transactions"
      subtitle="Review daily spending, merge duplicate emails, or combine related charges."
      actions={
        isConfigured ? (
          <Button
            type="button"
            size="sm"
            onPointerEnter={preloadAddTransactionDialog}
            onFocus={preloadAddTransactionDialog}
            onClick={() => setAddDialogOpen(true)}
          >
            Add transaction
          </Button>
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
          className="gap-4"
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

          <TabsContent value="transactions" className="space-y-6">
            <TransactionDateNavigation
              isAllDates={isAllDates}
              handleShiftRange={handleShiftRange}
              activeRange={activeRange}
              updateRange={updateRange}
              handleToggleAllDates={handleToggleAllDates}
            />
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2">
              <p
                role="status"
                className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium"
              >
                {allInRangeReviewed ? (
                  <>
                    <CheckCircle2Icon className="size-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
                    <span className="text-emerald-800 dark:text-emerald-300">
                      All transactions reviewed
                    </span>
                  </>
                ) : txQuery.isLoading || txQuery.isError ? (
                  <span className="text-muted-foreground">Review status</span>
                ) : (
                  <>
                    <Clock3Icon className="size-4 shrink-0 text-amber-700 dark:text-amber-300" />
                    <span>
                      {allOnPageReviewedButMoreUnreviewed
                        ? `Page reviewed · ${unreviewedInRangeCount} left`
                        : unreviewedInRangeCount > 0
                          ? `${unreviewedInRangeCount} need review`
                          : "No transactions to review"}
                    </span>
                  </>
                )}
              </p>
              {allOnPageReviewedButMoreUnreviewed &&
                activePage < totalPages && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(activePage + 1)}
                  >
                    Next page
                  </Button>
                )}
            </div>

            <TransactionList
              transactions={items}
              accounts={accountsListQuery.data ?? EMPTY_ACCOUNTS}
              timezone={timezone}
              isLoading={
                txQuery.isLoading || (!displayLedger && !txQuery.isError)
              }
              errorMessage={getErrorMessage(
                txQuery.isError,
                txQuery.error,
                "Failed to load transactions."
              )}
              search={filters.search}
              searchResetKey={searchResetKey}
              onSearchChange={handleSearchChange}
              category={filters.category}
              onCategoryChange={handleCategoryChange}
              tag={filters.tag}
              onTagChange={handleTagChange}
              accountId={filters.accountId}
              onAccountIdChange={handleAccountIdChange}
              source={filters.source}
              onSourceChange={handleSourceChange}
              unreviewedOnly={filters.unreviewed}
              onUnreviewedOnlyChange={handleUnreviewedOnlyChange}
              onResetFilters={handleResetFilters}
              selectedTransactions={selectedTransactions}
              onToggleRow={handleToggleRow}
              onToggleSelectAllPage={handleToggleSelectAllPage}
              onSelectTransaction={review.open}
              onOpenDuplicateMerge={() => setMergeMode("duplicate")}
              onOpenCombine={() => setMergeMode("combine")}
              onMarkAsTransfer={() =>
                setTransferTargets(
                  selectedTransactions.map((transaction) => ({
                    transaction,
                    title: transaction.remark,
                  }))
                )
              }
              onMarkReviewed={markReviewedMutation.mutate}
              isMarkingReviewed={markReviewedMutation.isPending}
              reviewErrorMessage={getErrorMessage(
                markReviewedMutation.isError,
                markReviewedMutation.error,
                "Failed to mark transactions reviewed."
              )}
              onDeleteSelected={(ids) => deleteTransactionsMutation.mutate(ids)}
              deleteDialogOpen={deleteDialogOpen}
              onDeleteDialogOpenChange={(open) => {
                if (!open && deleteTransactionsMutation.isPending) return
                setDeleteDialogOpen(open)
              }}
              isDeleting={deleteTransactionsMutation.isPending}
              deleteErrorMessage={getErrorMessage(
                deleteTransactionsMutation.isError,
                deleteTransactionsMutation.error,
                "Failed to delete transactions."
              )}
              page={activePage}
              pageSize={TRANSACTIONS_PAGE_SIZE}
              totalCount={totalCount}
              onPageChange={handlePageChange}
            />
          </TabsContent>

          <TabsContent value="skipped">
            {isSkippedTab && (
              <SkippedTransactionsList
                rows={skippedQuery.data?.items ?? []}
                withoutDraft={withoutDraft}
                onWithoutDraftChange={(value) => {
                  setWithoutDraft(value)
                  void setFilters({ skippedPage: 1 })
                }}
                onCardPayment={(row) =>
                  setTransferTargets([
                    {
                      title: row.subject || row.sender_email,
                      skippedEmailId: row.email_id,
                      amountMinor: row.amount_minor,
                      currency: row.currency,
                      occurredAtUtc: row.occurred_at_utc,
                      cardPayment: true,
                    },
                  ])
                }
                timezone={timezone}
                isLoading={
                  skippedQuery.isPending ||
                  skippedQuery.isPlaceholderData ||
                  skippedPageOutOfRange
                }
                errorMessage={getErrorMessage(
                  skippedQuery.isError,
                  skippedQuery.error,
                  "Failed to load skipped emails."
                )}
                triageError={triageError}
                pendingTriageVerdict={pendingVerdict}
                isUndoing={isUndoing}
                onTriageVerdict={(emailId, action) =>
                  applyVerdict({ emailId, action })
                }
                page={skippedPage}
                totalPages={skippedTotalPages}
                onPageChange={(page) => void setFilters({ skippedPage: page })}
              />
            )}
          </TabsContent>
        </Tabs>
      )}

      {transferTargets.length > 0 && (
        <TransferFormDialog
          targets={transferTargets}
          timezone={timezone}
          onClose={() => setTransferTargets([])}
          onSuccess={() => {
            clearSelection()
            clearActiveUndo()
          }}
        />
      )}

      {hasOpenedMergeDialog && (
        <ManualMergeDialog
          mode={mergeMode}
          transactions={mergeMode ? selectedTransactions : EMPTY_TRANSACTIONS}
          accounts={accountsListQuery.data ?? EMPTY_ACCOUNTS}
          timezone={timezone}
          onClose={() => setMergeMode(null)}
          onSuccess={() => {
            clearSelection()
            clearActiveUndo()
          }}
        />
      )}

      {hasOpenedInspector && (
        <TransactionInspectorDrawer
          review={review}
          accounts={accountsListQuery.data ?? EMPTY_ACCOUNTS}
          localCurrency={currency}
          timezone={timezone}
          onTransactionMutated={clearActiveUndo}
        />
      )}

      {hasOpenedAddDialog && (
        <AddTransactionDialog
          open={addDialogOpen}
          onOpenChange={setAddDialogOpen}
          accounts={accountsListQuery.data ?? EMPTY_ACCOUNTS}
          currency={currency}
          timezone={timezone}
        />
      )}

      {activeUndo && (
        <TriageUndoToast
          key={activeUndo.key}
          verdict={activeUndo.verdict}
          action={activeUndo.action}
          isUndoing={isUndoing}
          isVerdictPending={isVerdictPending}
          undoError={undoError}
          onUndo={() =>
            undoVerdict({
              undoPayload: activeUndo.verdict.undoPayload,
            })
          }
          onDismiss={clearActiveUndo}
        />
      )}
    </PageLayout>
  )
}
