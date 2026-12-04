"use client"

import {
  ArrowRightLeftIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  CopyIcon,
  MergeIcon,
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

export type TransactionListBulkBarProps = {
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
  onOpenDuplicateMerge: () => void
  onOpenCombine: () => void
  onDeleteSelected: (ids: string[]) => void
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
  onOpenDuplicateMerge,
  onOpenCombine,
  onDeleteSelected,
}: TransactionListBulkBarProps) {
  const eligibility = useMemo(
    () => getMergeEligibility(selectedTransactions),
    [selectedTransactions]
  )

  const disabledHint =
    eligibility.duplicateReason && eligibility.combineReason
      ? eligibility.combineReason
      : eligibility.duplicateReason

  const selectedTransactionNoun =
    selectedTransactions.length === 1 ? "transaction" : "transactions"

  return (
    <div className="space-y-1.5">
      <div
        className="flex flex-wrap items-center gap-1 rounded-4xl border border-border bg-summary p-1"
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
            onCheckedChange={(checked) =>
              onToggleSelectAllPage(Boolean(checked))
            }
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
          onClick={() =>
            onMarkReviewed(selectedTransactions.map((tx) => tx.id))
          }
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
  )
}
