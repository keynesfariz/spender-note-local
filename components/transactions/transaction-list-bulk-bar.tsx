"use client"

import {
  ArrowRightLeftIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  CopyIcon,
  MergeIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react"
import { useMemo } from "react"

import { DestructiveConfirmationContent } from "@/components/destructive-confirmation-content"
import { IconTooltip } from "@/components/icon-tooltip"
import { AlertDialog, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { type TransactionListItem } from "@/lib/api/types.generated"
import { getMergeEligibility } from "@/lib/transaction-merge"

type TransactionListBulkBarProps = {
  selectedTransactions: TransactionListItem[]
  hasTransactions: boolean
  isLoading: boolean
  allOnPageSelected: boolean
  someOnPageSelected: boolean
  isMarkingReviewed: boolean
  isDeleting: boolean
  deleteDialogOpen: boolean
  onDeleteDialogOpenChange: (open: boolean) => void
  onToggleSelectAllPage: (checked: boolean) => void
  onMarkReviewed: (ids: string[]) => void
  onMarkAsTransfer: () => void
  onBulkEdit: () => void
  onOpenDuplicateMerge: () => void
  onOpenCombine: () => void
  onDeleteSelected: (ids: string[]) => void
}

function isDisallowedForTransfer(tx: TransactionListItem): boolean {
  return tx.kind === "transfer" || tx.kind === "income" || tx.sourceCount === 0
}

export function getBulkEditButtonState(
  selected: readonly Pick<TransactionListItem, "kind">[],
  isBusy: boolean
): { disabled: boolean; showTransferTooltip: boolean } {
  const showTransferTooltip = selected.some((tx) => tx.kind === "transfer")
  return { disabled: showTransferTooltip || isBusy, showTransferTooltip }
}

function BulkEditButton({
  disabled,
  showTransferTooltip,
  onBulkEdit,
}: {
  disabled: boolean
  showTransferTooltip: boolean
  onBulkEdit: () => void
}) {
  if (!showTransferTooltip) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-9"
        disabled={disabled}
        onClick={onBulkEdit}
      >
        <PencilIcon aria-hidden="true" />
        <span>Edit</span>
      </Button>
    )
  }
  return (
    <IconTooltip label="Bulk edit is unavailable when transfers are selected.">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-9 aria-disabled:opacity-50 aria-disabled:hover:bg-transparent"
        disabled={disabled}
        focusableWhenDisabled
        aria-disabled={disabled}
        onClick={onBulkEdit}
      >
        <PencilIcon aria-hidden="true" />
        <span>Edit</span>
      </Button>
    </IconTooltip>
  )
}

function BulkMergeDropdown({
  eligibility,
  disabled,
  onOpenDuplicateMerge,
  onOpenCombine,
}: {
  eligibility: ReturnType<typeof getMergeEligibility>
  disabled: boolean
  onOpenDuplicateMerge: () => void
  onOpenCombine: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9"
            disabled={disabled}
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
            {eligibility.duplicateReason ??
              "Same charge reported by multiple emails"}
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
            {eligibility.combineReason ?? "Sum multiple charges into one entry"}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function BulkDeleteDialog({
  selectedCount,
  isDeleting,
  disabled,
  open,
  onOpenChange,
  onConfirm,
}: {
  selectedCount: number
  isDeleting: boolean
  disabled: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  const noun = selectedCount === 1 ? "transaction" : "transactions"

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="h-9"
            disabled={disabled}
          />
        }
      >
        <Trash2Icon aria-hidden="true" />
        <span>{isDeleting ? "Deleting..." : "Delete"}</span>
      </AlertDialogTrigger>
      <DestructiveConfirmationContent
        title={`Delete ${selectedCount} ${noun}?`}
        description={`This permanently deletes the selected ${noun} and marks any linked source emails as dismissed.`}
        confirmLabel={isDeleting ? "Deleting..." : "Delete forever"}
        confirmDisabled={isDeleting}
        cancelDisabled={isDeleting}
        onConfirm={onConfirm}
      />
    </AlertDialog>
  )
}

export function TransactionListBulkBar({
  selectedTransactions,
  hasTransactions,
  isLoading,
  allOnPageSelected,
  someOnPageSelected,
  isMarkingReviewed,
  isDeleting,
  deleteDialogOpen,
  onDeleteDialogOpenChange,
  onToggleSelectAllPage,
  onMarkReviewed,
  onMarkAsTransfer,
  onBulkEdit,
  onOpenDuplicateMerge,
  onOpenCombine,
  onDeleteSelected,
}: TransactionListBulkBarProps) {
  const eligibility = useMemo(
    () => getMergeEligibility(selectedTransactions),
    [selectedTransactions]
  )
  const isBusy = isMarkingReviewed || isDeleting
  const hasUnreviewed = selectedTransactions.some((tx) => tx.reviewed === 0)
  const transferDisabled =
    isBusy || selectedTransactions.some(isDisallowedForTransfer)
  const bulkEditState = getBulkEditButtonState(selectedTransactions, isBusy)
  const selectedIds = selectedTransactions.map((tx) => tx.id)

  return (
    <div
      className="transaction-list-toolbar flex flex-wrap items-center gap-1 rounded-4xl border border-border bg-card p-1"
      role="group"
      aria-label="Bulk actions"
    >
      <IconTooltip label="Select all on page">
        <Checkbox
          aria-label="Select all on page"
          className="mr-1 ml-1.5"
          disabled={!hasTransactions || isLoading}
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
        className="h-9"
        disabled={!hasUnreviewed || isBusy}
        onClick={() => onMarkReviewed(selectedIds)}
      >
        <CheckCircle2Icon aria-hidden="true" />
        <span>{isMarkingReviewed ? "Marking..." : "Mark reviewed"}</span>
      </Button>
      <BulkEditButton
        disabled={bulkEditState.disabled}
        showTransferTooltip={bulkEditState.showTransferTooltip}
        onBulkEdit={onBulkEdit}
      />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-9"
        disabled={transferDisabled}
        onClick={onMarkAsTransfer}
      >
        <ArrowRightLeftIcon aria-hidden="true" />
        <span>Mark as transfer</span>
      </Button>

      <BulkMergeDropdown
        eligibility={eligibility}
        disabled={isDeleting}
        onOpenDuplicateMerge={onOpenDuplicateMerge}
        onOpenCombine={onOpenCombine}
      />

      <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border" />

      <BulkDeleteDialog
        selectedCount={selectedTransactions.length}
        isDeleting={isDeleting}
        disabled={isBusy}
        open={deleteDialogOpen}
        onOpenChange={onDeleteDialogOpenChange}
        onConfirm={() => onDeleteSelected(selectedIds)}
      />
    </div>
  )
}
