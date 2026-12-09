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

function useConfiguredTransactionsController({
  accounts,
  timezone,
  onRefreshLocale,
}: {
  accounts: AccountOption[]
  timezone: string | null | undefined
  onRefreshLocale: () => Promise<unknown>
}) {
  const queryState = useLedgerQueryState(timezone, onRefreshLocale)
  const selection = useLedgerSelection()
  const [searchResetKey, setSearchResetKey] = useState(0)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [mergeMode, setMergeMode] = useState<ManualMergeMode | null>(null)
  const [transferTargets, setTransferTargets] = useState<TransferTarget[]>([])
  const [withoutDraft, setWithoutDraft] = useState(false)

  const triage = useTriageVerdict()
  const { setFilters } = queryState
  const syncSkippedPage = useCallback(
    (nextPage: number) => {
      void setFilters({ skippedPage: nextPage })
    },
    [setFilters]
  )
  const skipped = useSkippedTabQuery({
    enabled: queryState.isSkippedTab,
    skippedPage: queryState.skippedPage,
    withoutDraft,
    onSyncPage: syncSkippedPage,
  })

  const pendingCount = queryState.isSkippedTab
    ? skipped.skippedQuery.data?.totalCount
    : queryState.txData?.totalGhostCount

  const mutations = useLedgerMutations({
    totalCount: queryState.totalCount,
    effectivePage: queryState.effectivePage,
    currentPage: queryState.filters.page,
    clearSelection: selection.clearSelection,
    clearActiveUndo: triage.clearActiveUndo,
    onPageChange: (page) => void setFilters({ page }),
    onDeleteSettled: () => setDeleteDialogOpen(false),
  })

  const updateFilters = (patch: Parameters<typeof setFilters>[0]) => {
    void setFilters({ ...patch, page: 1 })
    selection.clearSelection()
    mutations.deleteTransactionsMutation.reset()
  }

  const updateRange = (next: { from: string; to: string }) => {
    updateFilters({ range: null, from: next.from, to: next.to })
  }

  const handleToggleAllDates = () => {
    updateFilters({
      range: queryState.isAllDates ? null : "all",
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
      unreviewed: null, untagged: null, uncategorized: null, type: null, minAmount: null, maxAmount: null,
    })
  }

  const handlePageChange = (nextPage: number) => {
    void setFilters({ page: clampPage(nextPage, queryState.totalPages) })
    selection.clearSelection()
    mutations.deleteTransactionsMutation.reset()
  }

  const review = useTransactionReview({
    params: queryState.ledgerParams,
    scope: queryState.reviewScope,
  })

  const selectedTransactions = useMemo(
    () => selectSelectedTransactions(queryState.items, selection.selectedIds),
    [queryState.items, selection.selectedIds]
  )
  const filterOptions = useTransactionFilterOptions(
    accounts,
    queryState.items,
    queryState.filters
  )

  return {
    queryState,
    selection,
    searchResetKey,
    deleteDialogOpen,
    setDeleteDialogOpen,
    mergeMode,
    setMergeMode,
    transferTargets,
    setTransferTargets,
    withoutDraft,
    setWithoutDraft,
    triage,
    syncSkippedPage,
    skipped,
    pendingCount,
    mutations,
    updateFilters,
    updateRange,
    handleToggleAllDates,
    handleResetFilters,
    handlePageChange,
    review,
    selectedTransactions,
    filterOptions,
  }
}

type ConfiguredTransactionsController = ReturnType<
  typeof useConfiguredTransactionsController
>

function TransactionsLedgerTabPanel({
  accounts,
  timezone,
  controller,
}: {
  accounts: AccountOption[]
  timezone: string | null | undefined
  controller: ConfiguredTransactionsController
}) {
  const { queryState, mutations, selection, review } = controller
  const { filters } = queryState

  return (
    <TabsContent value="transactions" className="space-y-4">
      <TransactionDateNavigation
        isAllDates={queryState.isAllDates}
        todayStr={queryState.todayStr}
        handleShiftRange={(direction) =>
          controller.updateRange(
            shiftDateRange(
              queryState.activeRange.from,
              queryState.activeRange.to,
              direction
            )
          )
        }
        activeRange={queryState.activeRange}
        updateRange={controller.updateRange}
        handleToggleAllDates={controller.handleToggleAllDates}
      />

      <TransactionList
        data={{
          transactions: queryState.items,
          accounts,
          timezone,
          isLoading: queryState.isLedgerLoading,
          errorMessage: getQueryErrorMessage(
            queryState.txQuery.isError,
            queryState.txQuery.error,
            "Failed to load transactions."
          ),
          onRetry: () => void queryState.txQuery.refetch(),
        }}
        filters={
          <TransactionListFilters
            values={{
              search: filters.search,
              searchResetKey: controller.searchResetKey,
              category: filters.category,
              tag: filters.tag,
              accountId: filters.accountId,
              source: filters.source,
              unreviewedOnly: filters.unreviewed,
            }}
            options={controller.filterOptions}
            actions={{
              onSearchChange: (search) => controller.updateFilters({ search }),
              onCategoryChange: (category) =>
                controller.updateFilters({ category }),
              onTagChange: (tag) => controller.updateFilters({ tag }),
              onAccountIdChange: (accountId) =>
                controller.updateFilters({ accountId }),
              onSourceChange: (source) => controller.updateFilters({ source }),
              onResetFilters: controller.handleResetFilters,
            }}
          />
        }
        toolbarEnd={
          <ReviewStatusToggleButton
            unreviewedOnly={filters.unreviewed}
            allInRangeReviewed={queryState.allInRangeReviewed}
            unreviewedInRangeCount={queryState.unreviewedInRangeCount}
            onToggle={() =>
              controller.updateFilters({ unreviewed: !filters.unreviewed })
            }
          />
        }
        emptyActions={
          <EmptyLedgerActions
            isAllDates={queryState.isAllDates}
            hasActiveFilters={hasActiveTransactionFilters(filters)}
            todayStr={queryState.todayStr}
            onSelectRange={controller.updateRange}
            onToggleAllDates={controller.handleToggleAllDates}
            onResetFilters={controller.handleResetFilters}
          />
        }
        pagination={{
          page: queryState.effectivePage,
          pageSize: TRANSACTIONS_PAGE_SIZE,
          totalCount: queryState.totalCount,
          onPageChange: controller.handlePageChange,
        }}
        selection={{
          selectedTransactions: controller.selectedTransactions,
          deleteDialogOpen: controller.deleteDialogOpen,
          onDeleteDialogOpenChange: controller.setDeleteDialogOpen,
          onToggleRow: selection.toggleRow,
          onToggleSelectAll: selection.toggleSelectAll,
          onOpenMerge: controller.setMergeMode,
        }}
        actions={{
          onSelectTransaction: review.open,
          onMarkAsTransfer: (selected) =>
            controller.setTransferTargets(
              selected.map((transaction) => ({
                transaction,
                title: transaction.remark,
              }))
            ),
          onMarkReviewed: mutations.markReviewedMutation.mutate,
          isMarkingReviewed: mutations.markReviewedMutation.isPending,
          reviewErrorMessage: getQueryErrorMessage(
            mutations.markReviewedMutation.isError,
            mutations.markReviewedMutation.error,
            "Failed to mark transactions reviewed."
          ),
          onDeleteSelected: (ids) =>
            mutations.deleteTransactionsMutation.mutate(ids),
          isDeleting: mutations.deleteTransactionsMutation.isPending,
          deleteErrorMessage: getQueryErrorMessage(
            mutations.deleteTransactionsMutation.isError,
            mutations.deleteTransactionsMutation.error,
            "Failed to delete transactions."
          ),
          onResetDeleteError: mutations.deleteTransactionsMutation.reset,
        }}
      />
    </TabsContent>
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
  const controller = useConfiguredTransactionsController({
    accounts,
    timezone,
    onRefreshLocale,
  })
  const { queryState, skipped, triage } = controller

  return (
    <>
      <Tabs
        className="transaction-view-tabs"
        value={queryState.filters.tab}
        onValueChange={(value) => {
          if (value === "transactions" || value === "skipped") {
            void queryState.setFilters({ tab: value })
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
            {controller.pendingCount !== undefined && (
              <Badge variant="secondary" className="tabular-nums">
                {controller.pendingCount}
                <span className="sr-only"> awaiting triage</span>
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TransactionsLedgerTabPanel
          accounts={accounts}
          timezone={timezone}
          controller={controller}
        />

        <TabsContent value="skipped">
          {queryState.isSkippedTab && (
            <SkippedTabPanel
              skippedQuery={skipped.skippedQuery}
              timezone={timezone}
              withoutDraft={controller.withoutDraft}
              triage={triage}
              effectiveSkippedPage={skipped.effectiveSkippedPage}
              skippedTotalPages={skipped.skippedTotalPages}
              onSyncSkippedPage={controller.syncSkippedPage}
              onWithoutDraftChange={controller.setWithoutDraft}
              onCardPayment={controller.setTransferTargets}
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
        transferTargets={controller.transferTargets}
        onCloseTransfer={() => controller.setTransferTargets([])}
        mergeMode={controller.mergeMode}
        onCloseMerge={() => controller.setMergeMode(null)}
        selectedTransactions={controller.selectedTransactions}
        onClearSelection={controller.selection.clearSelection}
        review={controller.review}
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
