"use client"

import { useQuery } from "@tanstack/react-query"
import { type ReactNode, useCallback, useMemo, useRef } from "react"

import { IconTooltip } from "@/components/icon-tooltip"
import { PaginationControls } from "@/components/pagination-controls"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { categoriesQuery } from "@/lib/api/categories"
import {
  type AccountOption,
  type TransactionListItem,
} from "@/lib/api/types.generated"
import { buildCategoryIconMap } from "@/lib/categories"
import { resolveRangeSelectionIds } from "@/lib/transaction-list"

import type { ManualMergeMode } from "./manual-merge-dialog"
import { TransactionListBulkBar } from "./transaction-list-bulk-bar"
import { TransactionRow } from "./transaction-row"

export type TransactionListData = {
  transactions: TransactionListItem[]
  accounts: AccountOption[]
  timezone: string | null | undefined
  isLoading: boolean
  errorMessage: string | null
  onRetry?: () => void
}

export type TransactionListPaginationProps = {
  page: number
  pageSize: number
  totalCount: number
  onPageChange: (nextPage: number) => void
}

export type TransactionListActionProps = {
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

export type TransactionListSelectionProps = {
  selectedTransactions: TransactionListItem[]
  deleteDialogOpen: boolean
  onDeleteDialogOpenChange: (open: boolean) => void
  onToggleRow: (id: string, checked: boolean) => void
  onToggleSelectAll: (ids: string[], checked: boolean) => void
  onOpenMerge: (mode: ManualMergeMode) => void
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
  const {
    transactions,
    accounts,
    timezone,
    isLoading,
    errorMessage,
    onRetry,
  } = data
  const { page, pageSize, totalCount, onPageChange } = pagination
  const {
    onSelectTransaction,
    onMarkAsTransfer: onMarkAsTransferWithSelection,
    onMarkReviewed,
    isMarkingReviewed,
    reviewErrorMessage,
    onDeleteSelected,
    isDeleting,
    deleteErrorMessage,
    onResetDeleteError,
  } = actions

  const {
    selectedTransactions,
    deleteDialogOpen,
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
  const onOpenCombine = useCallback(
    () => onOpenMerge("combine"),
    [onOpenMerge]
  )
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

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))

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

  return (
    <Card>
      <CardHeader className="-mb-3 gap-2">
        {selectedTransactions.length > 0 ? (
          <TransactionListBulkBar
            selectedTransactions={selectedTransactions}
            hasTransactions={transactions.length > 0}
            isLoading={isLoading}
            allOnPageSelected={allOnPageSelected}
            someOnPageSelected={someOnPageSelected}
            isMarkingReviewed={isMarkingReviewed}
            isDeleting={isDeleting}
            deleteDialogOpen={deleteDialogOpen}
            onDeleteDialogOpenChange={onDeleteDialogOpenChange}
            onToggleSelectAllPage={onToggleSelectAllPage}
            onMarkReviewed={onMarkReviewed}
            onMarkAsTransfer={onMarkAsTransfer}
            onOpenDuplicateMerge={onOpenDuplicateMerge}
            onOpenCombine={onOpenCombine}
            onDeleteSelected={onDeleteSelected}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2 rounded-4xl border border-border bg-summary p-1 [&_[data-slot=popover-trigger]]:h-8 [&_[data-slot=popover-trigger]]:border-transparent [&_[data-slot=popover-trigger]]:bg-transparent [&_[data-slot=popover-trigger]]:shadow-none [&_[data-slot=popover-trigger]:hover]:bg-card/70 [&_[data-slot=select-trigger]]:h-8 [&_[data-slot=select-trigger]]:border-transparent [&_[data-slot=select-trigger]]:bg-transparent [&_[data-slot=select-trigger]]:shadow-none [&_[data-slot=select-trigger]:hover]:bg-card/70 [&_input]:h-8 [&_input]:border-transparent [&_input]:bg-transparent [&_input]:shadow-none">
            <IconTooltip label="Select all on page (Shift+Click for range)">
              <Checkbox
                aria-label="Select all on page"
                className="ml-2"
                disabled={transactions.length === 0 || isLoading}
                checked={allOnPageSelected}
                indeterminate={someOnPageSelected}
                onCheckedChange={(checked) =>
                  onToggleSelectAllPage(Boolean(checked))
                }
              />
            </IconTooltip>
            {filters && (
              <>
                <span aria-hidden="true" className="h-4 w-px bg-border" />
                <div className="min-w-0 flex-1">{filters}</div>
              </>
            )}
            {toolbarEnd && (
              <>
                <span aria-hidden="true" className="h-4 w-px bg-border" />
                {toolbarEnd}
              </>
            )}
          </div>
        )}

        {reviewErrorMessage && (
          <Alert variant="destructive">
            <AlertDescription>{reviewErrorMessage}</AlertDescription>
          </Alert>
        )}
        {deleteErrorMessage && (
          <Alert variant="destructive">
            <AlertDescription>{deleteErrorMessage}</AlertDescription>
          </Alert>
        )}
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : errorMessage ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>{errorMessage}</span>
              {onRetry && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onRetry}
                >
                  Retry
                </Button>
              )}
            </AlertDescription>
          </Alert>
        ) : transactions.length === 0 ? (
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
        ) : (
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
                actionsDisabled={isMarkingReviewed || isDeleting}
                onToggleRow={handleRowToggle}
                onSelectTransaction={onSelectTransaction}
                onMarkReviewed={onMarkReviewed}
              />
            ))}
          </ul>
        )}
      </CardContent>

      {totalCount > 0 && (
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
      )}
    </Card>
  )
}
