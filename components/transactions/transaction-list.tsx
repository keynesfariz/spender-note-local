"use client"

import { useQuery } from "@tanstack/react-query"
import { type ReactNode, useCallback, useMemo, useRef } from "react"

import { IconTooltip } from "@/components/icon-tooltip"
import { PaginationControls } from "@/components/pagination-controls"
import { TransactionListErrorAlert } from "@/components/transactions/transaction-list-error-alert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { categoriesQuery } from "@/lib/api/categories"
import {
  type AccountOption,
  type TransactionListItem,
} from "@/lib/api/types.generated"
import { useNumberFormat } from "@/hooks/use-number-format"
import { buildCategoryIconMap } from "@/lib/categories"
import { resolveRangeSelectionIds } from "@/lib/transaction-list"

import type { ManualMergeMode } from "./manual-merge-dialog"
import { TransactionListBulkBar } from "./transaction-list-bulk-bar"
import { TransactionRow } from "./transaction-row"

type TransactionListData = {
  transactions: TransactionListItem[]
  accounts: AccountOption[]
  timezone: string | null | undefined
  isLoading: boolean
  errorMessage: string | null
  onRetry?: () => void
}

type TransactionListPaginationProps = {
  page: number
  pageSize: number
  totalCount: number
  onPageChange: (nextPage: number) => void
}

export type TransactionListActionProps = {
  onSelectTransaction: (id: string) => void
  onOpenTransactionNote: (id: string) => void
  onMarkAsTransfer: (selected: TransactionListItem[]) => void
  onMarkReviewed: (ids: string[]) => void
  isMarkingReviewed: boolean
  reviewErrorMessage: string | null
  onDeleteSelected: (ids: string[]) => void
  isDeleting: boolean
  deleteErrorMessage: string | null
  onResetDeleteError: () => void
}

export type TransactionListSelectionProps = {
  selectedTransactions: TransactionListItem[]
  deleteDialogOpen: boolean
  onDeleteDialogOpenChange: (open: boolean) => void
  onToggleRow: (id: string, checked: boolean) => void
  onToggleSelectAll: (ids: string[], checked: boolean) => void
  onOpenMerge: (mode: ManualMergeMode) => void
  onBulkEdit: () => void
}

function TransactionListBody({
  transactions,
  accountTypesById,
  categoryIconMap,
  timezone,
  selectedSet,
  isLoading,
  errorMessage,
  actionsDisabled,
  emptyActions,
  onRetry,
  onToggleRow,
  onSelectTransaction,
  onMarkReviewed,
  onOpenTransactionNote,
}: {
  transactions: TransactionListItem[]
  accountTypesById: Record<string, string>
  categoryIconMap: Map<string, string>
  timezone: string | null | undefined
  selectedSet: ReadonlySet<string>
  isLoading: boolean
  errorMessage: string | null
  actionsDisabled: boolean
  emptyActions?: ReactNode
  onRetry?: () => void
  onToggleRow: (id: string, checked: boolean, shiftKey?: boolean) => void
  onSelectTransaction: (id: string) => void
  onMarkReviewed: (ids: string[]) => void
  onOpenTransactionNote: (id: string) => void
}) {
  const numberFormat = useNumberFormat()
  if (isLoading) {
    return (
      <div className="space-y-3 py-2">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    )
  }

  if (errorMessage) {
    return (
      <TransactionListErrorAlert message={errorMessage} onRetry={onRetry} />
    )
  }

  if (transactions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-muted-foreground">
          No transactions match the current date range and filters.
        </p>
        {emptyActions && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {emptyActions}
          </div>
        )}
      </div>
    )
  }

  return (
    <ul className="space-y-1">
      {transactions.map((tx, idx) => (
        <TransactionRow
          key={tx.id}
          tx={tx}
          accountType={
            tx.account_id ? accountTypesById[tx.account_id] : undefined
          }
          categoryIcon={categoryIconMap.get(tx.category)}
          timezone={timezone}
          isSelected={selectedSet.has(tx.id)}
          separated={idx > 0}
          actionsDisabled={actionsDisabled}
          numberFormat={numberFormat}
          onToggleRow={onToggleRow}
          onSelectTransaction={onSelectTransaction}
          onMarkReviewed={onMarkReviewed}
          onOpenTransactionNote={onOpenTransactionNote}
        />
      ))}
    </ul>
  )
}

function TransactionListDefaultToolbar({
  hasTransactions,
  isLoading,
  allOnPageSelected,
  someOnPageSelected,
  filters,
  toolbarEnd,
  onToggleSelectAllPage,
}: {
  hasTransactions: boolean
  isLoading: boolean
  allOnPageSelected: boolean
  someOnPageSelected: boolean
  filters?: ReactNode
  toolbarEnd?: ReactNode
  onToggleSelectAllPage: (checked: boolean) => void
}) {
  return (
    <div className="transaction-list-toolbar flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-1 **:data-[slot=input]:bg-transparent **:data-[slot=input]:not-focus-visible:border-transparent lg:rounded-4xl">
      <IconTooltip label="Select all on page (Shift+Click for range)">
        <Checkbox
          aria-label="Select all on page"
          className="ml-2"
          disabled={!hasTransactions || isLoading}
          checked={allOnPageSelected}
          indeterminate={someOnPageSelected}
          onCheckedChange={(checked) => onToggleSelectAllPage(Boolean(checked))}
        />
      </IconTooltip>
      {filters && (
        <>
          <span
            aria-hidden="true"
            className="hidden h-4 w-px bg-border lg:inline-block"
          />
          <div className="min-w-0 flex-1">{filters}</div>
        </>
      )}
      {toolbarEnd && (
        <>
          <span
            aria-hidden="true"
            className="hidden h-4 w-px bg-border lg:inline-block"
          />
          {toolbarEnd}
        </>
      )}
    </div>
  )
}

function TransactionListFooter({
  page,
  pageSize,
  totalCount,
  isLoading,
  onPageChange,
}: {
  page: number
  pageSize: number
  totalCount: number
  isLoading: boolean
  onPageChange: (nextPage: number) => void
}) {
  if (totalCount <= 0) return null
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))

  return (
    <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
      <span>
        Showing {(page - 1) * pageSize + 1}–
        {Math.min(page * pageSize, totalCount)} of {totalCount}{" "}
        {totalCount === 1 ? "transaction" : "transactions"}
      </span>
      <div className="flex items-center gap-2">
        <PaginationControls
          page={page}
          totalPages={totalPages}
          isLoading={isLoading}
          onPageChange={onPageChange}
        />
      </div>
    </CardFooter>
  )
}

function useTransactionListController({
  transactions,
  accounts,
  selection,
  actions,
}: {
  transactions: TransactionListItem[]
  accounts: AccountOption[]
  selection: TransactionListSelectionProps
  actions: TransactionListActionProps
}) {
  const {
    onMarkAsTransfer: onMarkAsTransferWithSelection,
    isDeleting,
    onResetDeleteError,
  } = actions
  const {
    selectedTransactions,
    onDeleteDialogOpenChange: setDeleteDialogOpen,
    onToggleRow: toggleRow,
    onToggleSelectAll: toggleSelectAll,
    onOpenMerge,
  } = selection

  const onToggleRow = useCallback(
    (id: string, checked: boolean) => {
      onResetDeleteError()
      toggleRow(id, checked)
    },
    [onResetDeleteError, toggleRow]
  )

  const onToggleSelectAllPage = useCallback(
    (checked: boolean) => {
      onResetDeleteError()
      toggleSelectAll(
        transactions.map((tx) => tx.id),
        checked
      )
    },
    [onResetDeleteError, toggleSelectAll, transactions]
  )

  const onOpenDuplicateMerge = useCallback(
    () => onOpenMerge("duplicate"),
    [onOpenMerge]
  )
  const onOpenCombine = useCallback(() => onOpenMerge("combine"), [onOpenMerge])
  const onMarkAsTransfer = useCallback(
    () => onMarkAsTransferWithSelection(selectedTransactions),
    [onMarkAsTransferWithSelection, selectedTransactions]
  )
  const onDeleteDialogOpenChange = useCallback(
    (open: boolean) => {
      if (!open && isDeleting) return
      setDeleteDialogOpen(open)
    },
    [isDeleting, setDeleteDialogOpen]
  )

  const catListQuery = useQuery(categoriesQuery())
  const lastClickedIdRef = useRef<string | null>(null)

  const selectedSet = useMemo(
    () => new Set(selectedTransactions.map((tx) => tx.id)),
    [selectedTransactions]
  )

  const accountTypesById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const acc of accounts) {
      map[acc.id] = acc.type
    }
    return map
  }, [accounts])

  const allOnPageSelected =
    transactions.length > 0 &&
    selectedTransactions.length === transactions.length
  const someOnPageSelected =
    selectedTransactions.length > 0 && !allOnPageSelected

  const categoryIconMap = useMemo(
    () => buildCategoryIconMap(catListQuery.data),
    [catListQuery.data]
  )

  const handleRowToggle = useCallback(
    (id: string, checked: boolean, shiftKey?: boolean) => {
      const targetIds = resolveRangeSelectionIds(
        transactions.map((tx) => tx.id),
        lastClickedIdRef.current,
        id,
        shiftKey
      )
      for (const targetId of targetIds) {
        onToggleRow(targetId, checked)
      }
      lastClickedIdRef.current = id
    },
    [transactions, onToggleRow]
  )

  return {
    selectedSet,
    accountTypesById,
    allOnPageSelected,
    someOnPageSelected,
    categoryIconMap,
    handleRowToggle,
    onToggleSelectAllPage,
    onOpenDuplicateMerge,
    onOpenCombine,
    onMarkAsTransfer,
    onDeleteDialogOpenChange,
  }
}

export function TransactionList({
  data,
  filters,
  toolbarEnd,
  emptyActions,
  pagination,
  selection,
  actions,
}: {
  data: TransactionListData
  filters?: ReactNode
  toolbarEnd?: ReactNode
  emptyActions?: ReactNode
  pagination: TransactionListPaginationProps
  selection: TransactionListSelectionProps
  actions: TransactionListActionProps
}) {
  const controller = useTransactionListController({
    transactions: data.transactions,
    accounts: data.accounts,
    selection,
    actions,
  })
  const errorBanner = actions.reviewErrorMessage ?? actions.deleteErrorMessage
  const hasSelection = selection.selectedTransactions.length > 0

  return (
    <Card>
      <CardHeader className="-mb-3 gap-2">
        {hasSelection ? (
          <TransactionListBulkBar
            selectedTransactions={selection.selectedTransactions}
            hasTransactions={data.transactions.length > 0}
            isLoading={data.isLoading}
            allOnPageSelected={controller.allOnPageSelected}
            someOnPageSelected={controller.someOnPageSelected}
            isMarkingReviewed={actions.isMarkingReviewed}
            isDeleting={actions.isDeleting}
            deleteDialogOpen={selection.deleteDialogOpen}
            onDeleteDialogOpenChange={controller.onDeleteDialogOpenChange}
            onToggleSelectAllPage={controller.onToggleSelectAllPage}
            onMarkReviewed={actions.onMarkReviewed}
            onMarkAsTransfer={controller.onMarkAsTransfer}
            onBulkEdit={selection.onBulkEdit}
            onOpenDuplicateMerge={controller.onOpenDuplicateMerge}
            onOpenCombine={controller.onOpenCombine}
            onDeleteSelected={actions.onDeleteSelected}
          />
        ) : (
          <TransactionListDefaultToolbar
            hasTransactions={data.transactions.length > 0}
            isLoading={data.isLoading}
            allOnPageSelected={controller.allOnPageSelected}
            someOnPageSelected={controller.someOnPageSelected}
            filters={filters}
            toolbarEnd={toolbarEnd}
            onToggleSelectAllPage={controller.onToggleSelectAllPage}
          />
        )}

        {errorBanner && (
          <Alert variant="destructive">
            <AlertDescription>{errorBanner}</AlertDescription>
          </Alert>
        )}
      </CardHeader>

      <CardContent>
        <TransactionListBody
          transactions={data.transactions}
          accountTypesById={controller.accountTypesById}
          categoryIconMap={controller.categoryIconMap}
          timezone={data.timezone}
          selectedSet={controller.selectedSet}
          isLoading={data.isLoading}
          errorMessage={data.errorMessage}
          actionsDisabled={actions.isMarkingReviewed || actions.isDeleting}
          emptyActions={emptyActions}
          onRetry={data.onRetry}
          onToggleRow={controller.handleRowToggle}
          onSelectTransaction={actions.onSelectTransaction}
          onMarkReviewed={actions.onMarkReviewed}
          onOpenTransactionNote={actions.onOpenTransactionNote}
        />
      </CardContent>

      <TransactionListFooter
        page={pagination.page}
        pageSize={pagination.pageSize}
        totalCount={pagination.totalCount}
        isLoading={data.isLoading}
        onPageChange={pagination.onPageChange}
      />
    </Card>
  )
}
