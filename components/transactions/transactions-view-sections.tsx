"use client"

import { CheckCircle2Icon, Clock3Icon } from "lucide-react"
import dynamic from "next/dynamic"
import Link from "next/link"
import type { ComponentProps } from "react"

import type { ManualMergeMode } from "@/components/transactions/manual-merge-dialog"
import {
  AllDatesButton,
  ThisMonthButton,
  TransactionDateNavigation,
} from "@/components/transactions/transaction-date-navigation"
import { TransactionList } from "@/components/transactions/transaction-list"
import { TransactionListFilters } from "@/components/transactions/transaction-list-filters"
import { preloadAddTransactionDialog } from "@/components/transactions/transaction-ledger-dialogs"
import {
  getQueryErrorMessage,
  type useSkippedTabQuery,
  type useTransactionFilterOptions,
} from "@/components/transactions/transactions-view-hooks"
import type { TransferTarget } from "@/components/transfer/transfer-draft"
import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { TabsContent } from "@/components/ui/tabs"
import type { useTriageVerdict } from "@/hooks/use-triage-verdict"
import { TRANSACTIONS_PAGE_SIZE } from "@/lib/api/transactions"
import type {
  AccountOption,
  TransactionListItem,
} from "@/lib/api/types.generated"
import { clampPage } from "@/lib/transaction-ledger"

const SkippedTransactionsList = dynamic(
  () =>
    import("@/components/transactions/skipped-transactions-list").then(
      (mod) => mod.SkippedTransactionsList
    ),
  { loading: () => <Skeleton className="h-48 w-full" /> }
)

export function preloadSkippedTransactionsList() {
  void import("@/components/transactions/skipped-transactions-list").catch(
    () => {}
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
        <ThisMonthButton
          todayStr={todayStr}
          onSelectRange={onSelectRange}
          variant="outline"
          size="sm"
        />
      )}
      {!isAllDates && (
        <AllDatesButton
          onToggle={onToggleAllDates}
          variant="outline"
          size="sm"
          label="Show all dates"
        />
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

export function TransactionsPageActions({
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

export function SkippedTabPanel({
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
        errorMessage: getQueryErrorMessage(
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

type TransactionsLedgerTabPanelProps = {
  accounts: AccountOption[]
  timezone: string | null | undefined
  items: TransactionListItem[]
  activeRange: { from: string; to: string }
  isAllDates: boolean
  todayStr: string
  isLedgerLoading: boolean
  ledgerErrorMessage: string | null
  onRetryLedger: () => void
  filters: {
    values: ComponentProps<typeof TransactionListFilters>["values"]
    options: ReturnType<typeof useTransactionFilterOptions>
    onSearchChange: (search: string) => void
    onCategoryChange: (category: string) => void
    onTagChange: (tag: string) => void
    onAccountIdChange: (accountId: string) => void
    onSourceChange: ComponentProps<
      typeof TransactionListFilters
    >["actions"]["onSourceChange"]
    onResetFilters: () => void
  }
  unreviewedOnly: boolean
  allInRangeReviewed: boolean
  unreviewedInRangeCount: number
  hasActiveFilters: boolean
  effectivePage: number
  totalCount: number
  onPageChange: (page: number) => void
  onShiftRange: (direction: -1 | 1) => void
  onUpdateRange: (range: { from: string; to: string }) => void
  onToggleAllDates: () => void
  onToggleUnreviewed: () => void
  selectedTransactions: TransactionListItem[]
  deleteDialogOpen: boolean
  onDeleteDialogOpenChange: (open: boolean) => void
  onToggleRow: (id: string, checked: boolean) => void
  onToggleSelectAll: (ids: string[], checked: boolean) => void
  onOpenMerge: (mode: ManualMergeMode) => void
  onBulkEdit: () => void
  onSelectTransaction: (id: string) => void
  onMarkAsTransfer: (selected: TransactionListItem[]) => void
  onMarkReviewed: (ids: string[]) => void
  isMarkingReviewed: boolean
  reviewErrorMessage: string | null
  onDeleteSelected: (ids: string[]) => void
  isDeleting: boolean
  deleteErrorMessage: string | null
  onResetDeleteError: () => void
}

export function TransactionsLedgerTabPanel(
  props: TransactionsLedgerTabPanelProps
) {
  const { filters } = props
  return (
    <TabsContent value="transactions" className="space-y-4">
      <TransactionDateNavigation
        isAllDates={props.isAllDates}
        todayStr={props.todayStr}
        handleShiftRange={props.onShiftRange}
        activeRange={props.activeRange}
        updateRange={props.onUpdateRange}
        handleToggleAllDates={props.onToggleAllDates}
      />
      <TransactionList
        data={{
          transactions: props.items,
          accounts: props.accounts,
          timezone: props.timezone,
          isLoading: props.isLedgerLoading,
          errorMessage: props.ledgerErrorMessage,
          onRetry: props.onRetryLedger,
        }}
        filters={
          <TransactionListFilters
            values={filters.values}
            options={filters.options}
            actions={{
              onSearchChange: filters.onSearchChange,
              onCategoryChange: filters.onCategoryChange,
              onTagChange: filters.onTagChange,
              onAccountIdChange: filters.onAccountIdChange,
              onSourceChange: filters.onSourceChange,
              onResetFilters: filters.onResetFilters,
            }}
          />
        }
        toolbarEnd={
          <ReviewStatusToggleButton
            unreviewedOnly={props.unreviewedOnly}
            allInRangeReviewed={props.allInRangeReviewed}
            unreviewedInRangeCount={props.unreviewedInRangeCount}
            onToggle={props.onToggleUnreviewed}
          />
        }
        emptyActions={
          <EmptyLedgerActions
            isAllDates={props.isAllDates}
            hasActiveFilters={props.hasActiveFilters}
            todayStr={props.todayStr}
            onSelectRange={props.onUpdateRange}
            onToggleAllDates={props.onToggleAllDates}
            onResetFilters={filters.onResetFilters}
          />
        }
        pagination={{
          page: props.effectivePage,
          pageSize: TRANSACTIONS_PAGE_SIZE,
          totalCount: props.totalCount,
          onPageChange: props.onPageChange,
        }}
        selection={{
          selectedTransactions: props.selectedTransactions,
          deleteDialogOpen: props.deleteDialogOpen,
          onDeleteDialogOpenChange: props.onDeleteDialogOpenChange,
          onToggleRow: props.onToggleRow,
          onToggleSelectAll: props.onToggleSelectAll,
          onOpenMerge: props.onOpenMerge,
          onBulkEdit: props.onBulkEdit,
        }}
        actions={{
          onSelectTransaction: props.onSelectTransaction,
          onMarkAsTransfer: props.onMarkAsTransfer,
          onMarkReviewed: props.onMarkReviewed,
          isMarkingReviewed: props.isMarkingReviewed,
          reviewErrorMessage: props.reviewErrorMessage,
          onDeleteSelected: props.onDeleteSelected,
          isDeleting: props.isDeleting,
          deleteErrorMessage: props.deleteErrorMessage,
          onResetDeleteError: props.onResetDeleteError,
        }}
      />
    </TabsContent>
  )
}
