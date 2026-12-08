"use client"

import { useQuery } from "@tanstack/react-query"
import { useCallback, useMemo, useState } from "react"

import { LocaleSetupAlert } from "@/components/locale/locale-setup-alert"
import { PageLayout } from "@/components/PageLayout"
import type { ManualMergeMode } from "@/components/transactions/manual-merge-dialog"
import { TransactionDateNavigation } from "@/components/transactions/transaction-date-navigation"
import { TransactionLedgerDialogs } from "@/components/transactions/transaction-ledger-dialogs"
import { TransactionList } from "@/components/transactions/transaction-list"
import { TransactionListFilters } from "@/components/transactions/transaction-list-filters"
import {
  getQueryErrorMessage,
  hasActiveTransactionFilters,
  resolveLocaleState,
  useLedgerMutations,
  useLedgerQueryState,
  useLedgerSelection,
  useSkippedTabQuery,
  useTransactionFilterOptions,
} from "@/components/transactions/transactions-view-hooks"
import {
  EmptyLedgerActions,
  preloadSkippedTransactionsList,
  ReviewStatusToggleButton,
  SkippedTabPanel,
  TransactionsPageActions,
} from "@/components/transactions/transactions-view-sections"
import type { TransferTarget } from "@/components/transfer/transfer-draft"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useTransactionReview } from "@/hooks/use-transaction-review"
import { useTriageVerdict } from "@/hooks/use-triage-verdict"
import { accountOptionsQuery } from "@/lib/api/accounts"
import { localeQuery } from "@/lib/api/settings"
import { TRANSACTIONS_PAGE_SIZE } from "@/lib/api/transactions"
import type { AccountOption } from "@/lib/api/types.generated"
import { shiftDateRange } from "@/lib/format"
import { clampPage, selectSelectedTransactions } from "@/lib/transaction-ledger"

const EMPTY_ACCOUNTS: AccountOption[] = []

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

  const { timezone, currency, isConfigured } = resolveLocaleState(
    settingsDataQuery.data
  )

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
              errorMessage: getQueryErrorMessage(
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
              reviewErrorMessage: getQueryErrorMessage(
                markReviewedMutation.isError,
                markReviewedMutation.error,
                "Failed to mark transactions reviewed."
              ),
              onDeleteSelected: (ids) => deleteTransactionsMutation.mutate(ids),
              isDeleting: deleteTransactionsMutation.isPending,
              deleteErrorMessage: getQueryErrorMessage(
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
