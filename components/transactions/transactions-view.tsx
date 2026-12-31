"use client"

import { useQuery } from "@tanstack/react-query"
import { useCallback, useMemo, useState } from "react"

import { LocaleSetupAlert } from "@/components/locale/locale-setup-alert"
import { PageLayout } from "@/components/PageLayout"
import { TransactionLedgerDialogs } from "@/components/transactions/transaction-ledger-dialogs"
import {
  getQueryErrorMessage,
  hasActiveTransactionFilters,
  resolveLocaleState,
  useLedgerMutations,
  useLedgerQueryState,
  useLedgerSelection,
  useSkippedTabQuery,
  useTransactionDialogSessions,
  useTransactionFilterOptions,
} from "@/components/transactions/transactions-view-hooks"
import {
  preloadSkippedTransactionsList,
  SkippedTabPanel,
  TransactionsLedgerTabPanel,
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
      unreviewed: null,
      untagged: null,
      uncategorized: null,
      type: null,
      sort: null,
      minAmount: null,
      maxAmount: null,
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
  const dialogSessions = useTransactionDialogSessions(selectedTransactions)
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
    ...dialogSessions,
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
  const openTransactionNote = useCallback(
    (id: string) => controller.review.open(id, "note"),
    [controller.review.open]
  )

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
          items={queryState.items}
          activeRange={queryState.activeRange}
          isAllDates={queryState.isAllDates}
          todayStr={queryState.todayStr}
          isLedgerLoading={queryState.isLedgerLoading}
          ledgerErrorMessage={getQueryErrorMessage(
            queryState.txQuery.isError,
            queryState.txQuery.error,
            "Failed to load transactions."
          )}
          onRetryLedger={() => void queryState.txQuery.refetch()}
          filters={{
            values: {
              search: queryState.filters.search,
              searchResetKey: controller.searchResetKey,
              category: queryState.filters.category,
              tag: queryState.filters.tag,
              accountId: queryState.filters.accountId,
              source: queryState.filters.source,
              type: queryState.filters.type,
              sort: queryState.filters.sort,
              unreviewedOnly: queryState.filters.unreviewed,
            },
            options: controller.filterOptions,
            onSearchChange: (search) => controller.updateFilters({ search }),
            onCategoryChange: (category) =>
              controller.updateFilters({ category }),
            onTagChange: (tag) => controller.updateFilters({ tag }),
            onAccountIdChange: (accountId) =>
              controller.updateFilters({ accountId }),
            onSourceChange: (source) => controller.updateFilters({ source }),
            onTypeChange: (type) => controller.updateFilters({ type }),
            onSortChange: (sort) => controller.updateFilters({ sort }),
            onResetFilters: controller.handleResetFilters,
          }}
          unreviewedOnly={queryState.filters.unreviewed}
          allInRangeReviewed={queryState.allInRangeReviewed}
          unreviewedInRangeCount={queryState.unreviewedInRangeCount}
          hasActiveFilters={hasActiveTransactionFilters(queryState.filters)}
          effectivePage={queryState.effectivePage}
          totalCount={queryState.totalCount}
          onPageChange={controller.handlePageChange}
          onShiftRange={(direction) =>
            controller.updateRange(
              shiftDateRange(
                queryState.activeRange.from,
                queryState.activeRange.to,
                direction
              )
            )
          }
          onUpdateRange={controller.updateRange}
          onToggleAllDates={controller.handleToggleAllDates}
          onToggleUnreviewed={() =>
            controller.updateFilters({
              unreviewed: !queryState.filters.unreviewed,
            })
          }
          selection={{
            selectedTransactions: controller.selectedTransactions,
            deleteDialogOpen: controller.deleteDialogOpen,
            onDeleteDialogOpenChange: controller.setDeleteDialogOpen,
            onToggleRow: controller.selection.toggleRow,
            onToggleSelectAll: controller.selection.toggleSelectAll,
            onOpenMerge: controller.openMerge,
            onBulkEdit: controller.openBulkEdit,
          }}
          actions={{
            onSelectTransaction: controller.review.open,
            onOpenTransactionNote: openTransactionNote,
            onMarkAsTransfer: (selected) =>
              controller.setTransferTargets(
                selected.map((transaction) => ({
                  transaction,
                  title: transaction.remark,
                }))
              ),
            onMarkReviewed: controller.mutations.markReviewedMutation.mutate,
            isMarkingReviewed:
              controller.mutations.markReviewedMutation.isPending,
            reviewErrorMessage: getQueryErrorMessage(
              controller.mutations.markReviewedMutation.isError,
              controller.mutations.markReviewedMutation.error,
              "Failed to mark transactions reviewed."
            ),
            onDeleteSelected: (ids) =>
              controller.mutations.deleteTransactionsMutation.mutate(ids),
            isDeleting:
              controller.mutations.deleteTransactionsMutation.isPending,
            deleteErrorMessage: getQueryErrorMessage(
              controller.mutations.deleteTransactionsMutation.isError,
              controller.mutations.deleteTransactionsMutation.error,
              "Failed to delete transactions."
            ),
            onResetDeleteError:
              controller.mutations.deleteTransactionsMutation.reset,
          }}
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
        mergeSession={controller.mergeSession}
        onCloseMerge={controller.closeMerge}
        bulkEditSession={controller.bulkEditSession}
        onCloseBulkEdit={controller.closeBulkEdit}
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
