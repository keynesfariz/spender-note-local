"use client"

import { TransactionListFilters } from "./transaction-list-filters"
import { useQuery } from "@tanstack/react-query"
import {
  ArrowRightLeftIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  Clock3Icon,
  CopyIcon,
  MergeIcon,
  Trash2Icon,
} from "lucide-react"
import { useCallback, useMemo, useRef } from "react"

import { PaginationControls } from "@/components/pagination-controls"

import { DestructiveConfirmationContent } from "@/components/destructive-confirmation-content"
import { IconTooltip } from "@/components/icon-tooltip"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertDialog, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import {
  type AccountOption,
  type TransactionListItem,
} from "@/lib/api/types.generated"
import {
  buildCategoryIconMap,
  buildCategorySelectOptions,
} from "@/lib/categories"
import { getMergeEligibility } from "@/lib/transaction-merge"
import {
  selectSelectedTransactions,
  useTransactionLedgerStore,
} from "@/stores/transaction-ledger-store"
import { TransactionRow } from "./transaction-row"
import { type TransactionSourceFilter } from "./transaction-list-filters"

export type TransactionListData = {
  transactions: TransactionListItem[]
  accounts: AccountOption[]
  timezone: string | null | undefined
  isLoading: boolean
  errorMessage: string | null
  onRetry?: () => void
  isAllDates?: boolean
  allInRangeReviewed?: boolean
  unreviewedInRangeCount?: number
}

export type TransactionListFilterProps = {
  search: string
  onSearchChange: (value: string) => void
  category: string
  onCategoryChange: (value: string) => void
  tag: string
  onTagChange: (value: string) => void
  accountId: string
  onAccountIdChange: (value: string) => void
  source: TransactionSourceFilter
  onSourceChange: (value: TransactionSourceFilter) => void
  unreviewedOnly: boolean
  onUnreviewedOnlyChange: (value: boolean) => void
  onResetFilters: () => void
  onViewThisMonth?: () => void
  onShowAllDates?: () => void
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

export function TransactionList({
  data,
  filters,
  pagination,
  actions,
}: {
  data: TransactionListData
  filters: TransactionListFilterProps
  pagination: TransactionListPaginationProps
  actions: TransactionListActionProps
}) {
  const {
    transactions,
    accounts,
    timezone,
    isLoading,
    errorMessage,
    onRetry,
    isAllDates,
    allInRangeReviewed,
    unreviewedInRangeCount,
  } = data
  const {
    search,
    onSearchChange,
    category,
    onCategoryChange,
    tag,
    onTagChange,
    accountId,
    onAccountIdChange,
    source,
    onSourceChange,
    unreviewedOnly,
    onUnreviewedOnlyChange,
    onResetFilters,
    onViewThisMonth,
    onShowAllDates,
  } = filters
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

  const selectedIds = useTransactionLedgerStore((s) => s.selectedIds)
  const searchResetKey = useTransactionLedgerStore((s) => s.searchResetKey)
  const deleteDialogOpen = useTransactionLedgerStore((s) => s.deleteDialogOpen)
  const setDeleteDialogOpen = useTransactionLedgerStore(
    (s) => s.setDeleteDialogOpen
  )
  const setMergeMode = useTransactionLedgerStore((s) => s.setMergeMode)
  const toggleRow = useTransactionLedgerStore((s) => s.toggleRow)
  const toggleSelectAll = useTransactionLedgerStore((s) => s.toggleSelectAll)

  const selectedTransactions = useMemo(
    () => selectSelectedTransactions(transactions, selectedIds),
    [selectedIds, transactions]
  )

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
    () => setMergeMode("duplicate"),
    [setMergeMode]
  )
  const onOpenCombine = useCallback(
    () => setMergeMode("combine"),
    [setMergeMode]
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
  const tagListQuery = useQuery(tagsQuery())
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

  const eligibility = useMemo(
    () => getMergeEligibility(selectedTransactions),
    [selectedTransactions]
  )
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))

  const disabledHint =
    eligibility.duplicateReason && eligibility.combineReason
      ? eligibility.combineReason
      : eligibility.duplicateReason

  const categoryIconMap = useMemo(
    () => buildCategoryIconMap(catListQuery.data),
    [catListQuery.data]
  )

  const categoryFilterItems = useMemo(
    () => [
      { value: "", label: "All categories" },
      ...buildCategorySelectOptions(catListQuery.data, category),
    ],
    [catListQuery.data, category]
  )

  const tagFilterItems = useMemo(() => {
    const items = [
      { value: "", label: "All tags" },
      ...(tagListQuery.data ?? []).map((t) => ({
        value: t.name,
        label: t.name,
      })),
    ]
    if (tag && !items.some((item) => item.value === tag)) {
      items.push({ value: tag, label: tag })
    }
    return items
  }, [tagListQuery.data, tag])

  const baseAccountFilterItems = useMemo(
    () => [
      { value: "all", label: "All accounts" },
      { value: "unassigned", label: "Unassigned" },
      ...accounts.map((acct) => ({ value: acct.id, label: acct.name })),
    ],
    [accounts]
  )

  const missingAccountLabel = useMemo(() => {
    if (
      accountId === "all" ||
      accountId === "unassigned" ||
      baseAccountFilterItems.some((item) => item.value === accountId)
    ) {
      return null
    }
    return (
      transactions.find((tx) => tx.account_id === accountId && tx.account_name)
        ?.account_name ?? "Account"
    )
  }, [accountId, baseAccountFilterItems, transactions])

  const accountFilterItems = useMemo(
    () =>
      missingAccountLabel
        ? [
            ...baseAccountFilterItems,
            { value: accountId, label: missingAccountLabel },
          ]
        : baseAccountFilterItems,
    [accountId, baseAccountFilterItems, missingAccountLabel]
  )

  const selectedTransactionNoun =
    selectedTransactions.length === 1 ? "transaction" : "transactions"

  const handleRowToggle = useCallback(
    (id: string, checked: boolean, shiftKey?: boolean) => {
      if (shiftKey && lastClickedIdRef.current) {
        const startIdx = transactions.findIndex(
          (tx) => tx.id === lastClickedIdRef.current
        )
        const endIdx = transactions.findIndex((tx) => tx.id === id)
        if (startIdx !== -1 && endIdx !== -1) {
          const [from, to] =
            startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx]
          for (let i = from; i <= to; i += 1) {
            onToggleRow(transactions[i].id, checked)
          }
          lastClickedIdRef.current = id
          return
        }
      }
      lastClickedIdRef.current = id
      onToggleRow(id, checked)
    },
    [transactions, onToggleRow]
  )

  const filterBar = (
    <TransactionListFilters
      values={{
        search,
        searchResetKey,
        category,
        tag,
        accountId,
        source,
        unreviewedOnly,
      }}
      options={{
        categoryFilterItems,
        tagFilterItems,
        accountFilterItems,
        categoryIconMap,
      }}
      actions={{
        onSearchChange,
        onCategoryChange,
        onTagChange,
        onAccountIdChange,
        onSourceChange,
        onResetFilters,
      }}
    />
  )

  const bulkActionsRow = (
    <>
      <IconTooltip label="Select all on page">
        <Checkbox
          aria-label="Select all on page"
          className="mr-1 ml-1.5"
          disabled={transactions.length === 0 || isLoading}
          checked={allOnPageSelected}
          indeterminate={someOnPageSelected}
          onCheckedChange={(checked) => onToggleSelectAllPage(Boolean(checked))}
        />
      </IconTooltip>
      <span
        role="status"
        className="mr-1 text-xs font-medium text-foreground tabular-nums"
      >
        {selectedTransactions.length} selected
      </span>
      <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border" />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-8 hover:bg-card/80"
        disabled={
          !selectedTransactions.some((tx) => tx.reviewed === 0) ||
          isMarkingReviewed ||
          isDeleting
        }
        onClick={() => onMarkReviewed(selectedTransactions.map((tx) => tx.id))}
      >
        <CheckCircle2Icon aria-hidden="true" />
        <span>{isMarkingReviewed ? "Marking..." : "Mark reviewed"}</span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-8 hover:bg-card/80"
        disabled={
          isMarkingReviewed ||
          isDeleting ||
          selectedTransactions.some(
            (tx) =>
              tx.kind === "transfer" ||
              tx.kind === "income" ||
              tx.sourceCount === 0
          )
        }
        onClick={onMarkAsTransfer}
      >
        <ArrowRightLeftIcon aria-hidden="true" />
        <span>Mark as transfer</span>
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 hover:bg-card/80"
              disabled={
                isDeleting ||
                (!eligibility.canDuplicate && !eligibility.canCombine)
              }
              aria-describedby={
                disabledHint ? "merge-eligibility-reason" : undefined
              }
            />
          }
        >
          <MergeIcon aria-hidden="true" />
          <span>Merge</span>
          <ChevronDownIcon className="size-3.5" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuItem
            disabled={!eligibility.canDuplicate}
            onClick={onOpenDuplicateMerge}
            className="flex flex-col items-start gap-0.5 py-2"
          >
            <span className="flex items-center gap-1.5 font-medium">
              <CopyIcon className="size-3.5" aria-hidden="true" />
              Duplicate merge
            </span>
            <span className="text-xs text-muted-foreground">
              Same charge reported by multiple emails
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!eligibility.canCombine}
            onClick={onOpenCombine}
            className="flex flex-col items-start gap-0.5 py-2"
          >
            <span className="flex items-center gap-1.5 font-medium">
              <MergeIcon className="size-3.5" aria-hidden="true" />
              Combine transactions
            </span>
            <span className="text-xs text-muted-foreground">
              Sum multiple charges into one entry
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border" />

      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={onDeleteDialogOpenChange}
      >
        <AlertDialogTrigger
          render={
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-8"
              disabled={isDeleting || isMarkingReviewed}
            />
          }
        >
          <Trash2Icon aria-hidden="true" />
          <span>{isDeleting ? "Deleting..." : "Delete"}</span>
        </AlertDialogTrigger>
        <DestructiveConfirmationContent
          title={`Delete ${selectedTransactions.length} ${selectedTransactionNoun}?`}
          description={`This permanently deletes the selected ${selectedTransactionNoun} and marks any linked source emails as dismissed.`}
          confirmLabel={isDeleting ? "Deleting..." : "Delete forever"}
          confirmDisabled={isDeleting}
          cancelDisabled={isDeleting}
          onConfirm={() =>
            onDeleteSelected(selectedTransactions.map((tx) => tx.id))
          }
        />
      </AlertDialog>
    </>
  )

  return (
    <Card>
      <CardHeader className="-mb-3 gap-2">
        {selectedTransactions.length > 0 ? (
          <div className="space-y-1.5">
            <div
              className="flex flex-wrap items-center gap-1 rounded-4xl border border-border bg-summary p-1"
              role="group"
              aria-label="Bulk actions"
            >
              {bulkActionsRow}
            </div>
            {disabledHint && (
              <p
                id="merge-eligibility-reason"
                className="px-3 text-xs text-muted-foreground"
              >
                {disabledHint}
              </p>
            )}
          </div>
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
            <span aria-hidden="true" className="h-4 w-px bg-border" />
            <div className="min-w-0 flex-1">{filterBar}</div>
            <span aria-hidden="true" className="h-4 w-px bg-border" />
            <Button
              type="button"
              variant={unreviewedOnly ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={unreviewedOnly}
              onClick={() => onUnreviewedOnlyChange(!unreviewedOnly)}
              className="h-8 gap-1.5 px-3 hover:bg-card/70"
            >
              {allInRangeReviewed ? (
                <>
                  <CheckCircle2Icon
                    className="size-3.5 text-primary"
                    aria-hidden="true"
                  />
                  <span>All reviewed</span>
                </>
              ) : (unreviewedInRangeCount ?? 0) > 0 ? (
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
            <div className="flex flex-wrap items-center justify-center gap-2">
              {!isAllDates && onViewThisMonth && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onViewThisMonth}
                >
                  View this month
                </Button>
              )}
              {!isAllDates && onShowAllDates && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onShowAllDates}
                >
                  Show all dates
                </Button>
              )}
              {(search ||
                category ||
                tag ||
                accountId !== "all" ||
                source !== "all" ||
                unreviewedOnly) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onResetFilters}
                >
                  Reset filters
                </Button>
              )}
            </div>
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
