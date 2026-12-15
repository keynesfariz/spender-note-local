"use client"

import { useMutation } from "@tanstack/react-query"
import {
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { deleteCategoriesApi } from "@/lib/api/categories"
import { deleteTagsApi } from "@/lib/api/tags"
import {
  type CategorySummary,
  type TagSummary,
} from "@/lib/api/types.generated"
import { DEFAULT_CATEGORY, type SelectOption } from "@/lib/categories"
import { formatTxCount } from "@/lib/format"
import {
  buildBulkCategoryReplacementOptions,
  resolveBulkReplacementValue,
  shouldCloseBulkDialog,
  type TaxonomyItemBase,
} from "@/lib/taxonomy-list"
import { selectSelectedTransactions } from "@/lib/transaction-ledger"

import {
  DeleteDialogError,
  DeleteDialogFooter,
  ReplacementCategorySelect,
} from "./taxonomy-dialog-shared"
import {
  finalFocusFor,
  usePendingGuardedClose,
  useTaxonomyInvalidation,
  type EditorFocus,
} from "./taxonomy-ui"

type BulkDeleteCategoriesDialogProps = {
  selectedIds: readonly string[]
  categories: CategorySummary[]
  onCompleted: () => void
} & { focus: EditorFocus }

type BulkDeleteTagsDialogProps = {
  selectedIds: readonly string[]
  tags: TagSummary[]
  onCompleted: () => void
} & { focus: EditorFocus }

function useCloseWhenEmpty(
  count: number,
  setOpen: (open: boolean) => void,
  isPending: boolean,
  hasError: boolean
): void {
  useEffect(() => {
    if (shouldCloseBulkDialog({ itemCount: count, isPending, hasError })) {
      setOpen(false)
    }
  }, [count, hasError, isPending, setOpen])
}

function useBulkDeleteMutation({
  mutationFn,
  invalidate,
  setOpen,
  onCompleted,
}: {
  mutationFn: () => Promise<unknown>
  invalidate: () => Promise<unknown[]>
  setOpen: Dispatch<SetStateAction<boolean>>
  onCompleted: () => void
}) {
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await invalidate()
      setOpen(false)
      onCompleted()
    },
    onError: () => {
      void invalidate()
    },
  })
}

function totalTransactionCount(
  items: readonly Pick<TaxonomyItemBase, "transaction_count">[]
): number {
  return items.reduce((sum, item) => sum + item.transaction_count, 0)
}

function isConfirmDisabled(isPending: boolean, count: number): boolean {
  return isPending || count === 0
}

function deleteButtonLabel(isPending: boolean, activeLabel: string): string {
  return isPending ? "Deleting…" : activeLabel
}

function SelectedNamesList({ names }: { names: readonly string[] }) {
  return (
    <ul className="max-h-40 space-y-1 overflow-y-auto rounded-2xl bg-muted/40 p-3 text-sm">
      {names.map((name) => (
        <li key={name} className="truncate">
          {name}
        </li>
      ))}
    </ul>
  )
}

function categoryDeleteTitle(count: number): string {
  return count === 1 ? "Delete 1 category?" : `Delete ${count} categories?`
}

function categoryImpactText(total: number, replacement: string): string {
  if (total > 0) {
    return `${formatTxCount(total)} will be reassigned to "${replacement}".`
  }
  return "No transactions are currently assigned to these categories."
}

export function BulkDeleteCategoriesDialog({
  selectedIds,
  categories,
  focus,
  onCompleted,
}: BulkDeleteCategoriesDialogProps) {
  const [open, setOpen] = useState(true)
  const [replacementCategory, setReplacementCategory] =
    useState(DEFAULT_CATEGORY)
  const invalidate = useTaxonomyInvalidation("categories")
  const [snapshot] = useState(() =>
    selectSelectedTransactions(categories, selectedIds)
  )
  const [frozenOptions] = useState<SelectOption[]>(() =>
    buildBulkCategoryReplacementOptions(categories, selectedIds)
  )

  const resolvedReplacement = useMemo(
    () => resolveBulkReplacementValue(replacementCategory, frozenOptions),
    [frozenOptions, replacementCategory]
  )
  const totalTransactions = useMemo(
    () => totalTransactionCount(snapshot),
    [snapshot]
  )
  const selectedNames = useMemo(
    () => snapshot.map((category) => category.name),
    [snapshot]
  )

  const deleteMutation = useBulkDeleteMutation({
    mutationFn: () =>
      deleteCategoriesApi({
        categoryIds: snapshot.map((category) => category.id),
        replaceWithCategory: resolvedReplacement,
      }),
    invalidate,
    setOpen,
    onCompleted,
  })
  const handleOpenChange = usePendingGuardedClose(deleteMutation.isPending, setOpen)
  useCloseWhenEmpty(
    snapshot.length,
    setOpen,
    deleteMutation.isPending,
    deleteMutation.error != null
  )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent finalFocus={() => finalFocusFor(focus)}>
        <DialogHeader>
          <DialogTitle>
            {categoryDeleteTitle(snapshot.length)}
          </DialogTitle>
          <DialogDescription>
            {categoryImpactText(totalTransactions, resolvedReplacement)}
          </DialogDescription>
        </DialogHeader>

        <SelectedNamesList names={selectedNames} />

        <DeleteDialogError
          error={deleteMutation.error}
          fallback="Failed to delete categories."
        />

        <ReplacementCategorySelect
          options={frozenOptions}
          value={resolvedReplacement}
          onValueChange={setReplacementCategory}
          disabled={deleteMutation.isPending}
        />

        <DeleteDialogFooter
          isPending={deleteMutation.isPending}
          confirmDisabled={isConfirmDisabled(
            deleteMutation.isPending,
            snapshot.length
          )}
          confirmLabel={deleteButtonLabel(
            deleteMutation.isPending,
            "Delete categories"
          )}
          onConfirm={() => deleteMutation.mutate()}
        />
      </DialogContent>
    </Dialog>
  )
}

function tagDeleteTitle(count: number): string {
  return count === 1 ? "Delete 1 tag?" : `Delete ${count} tags?`
}

function tagImpactText(count: number, totalAssignments: number): string {
  if (totalAssignments === 0) return ""
  if (count === 1) {
    return `${formatTxCount(totalAssignments)} will lose this tag; the transactions themselves remain intact.`
  }
  return `Removes ${totalAssignments} tag assignments across your transactions; transactions remain intact.`
}

export function BulkDeleteTagsDialog({
  selectedIds,
  tags,
  focus,
  onCompleted,
}: BulkDeleteTagsDialogProps) {
  const [open, setOpen] = useState(true)
  const invalidate = useTaxonomyInvalidation("tags")
  const [snapshot] = useState(() =>
    selectSelectedTransactions(tags, selectedIds)
  )

  const totalAssignments = useMemo(
    () => totalTransactionCount(snapshot),
    [snapshot]
  )
  const selectedNames = useMemo(
    () => snapshot.map((tag) => tag.name),
    [snapshot]
  )
  const impactText = tagImpactText(snapshot.length, totalAssignments)

  const deleteMutation = useBulkDeleteMutation({
    mutationFn: () => deleteTagsApi(snapshot.map((tag) => tag.id)),
    invalidate,
    setOpen,
    onCompleted,
  })
  const handleOpenChange = usePendingGuardedClose(deleteMutation.isPending, setOpen)
  useCloseWhenEmpty(
    snapshot.length,
    setOpen,
    deleteMutation.isPending,
    deleteMutation.error != null
  )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent finalFocus={() => finalFocusFor(focus)}>
        <DialogHeader>
          <DialogTitle>{tagDeleteTitle(snapshot.length)}</DialogTitle>
          <DialogDescription>
            {impactText || "This cannot be undone."}
          </DialogDescription>
        </DialogHeader>

        <SelectedNamesList names={selectedNames} />

        <DeleteDialogError
          error={deleteMutation.error}
          fallback="Failed to delete tags."
        />

        <DeleteDialogFooter
          isPending={deleteMutation.isPending}
          confirmDisabled={isConfirmDisabled(
            deleteMutation.isPending,
            snapshot.length
          )}
          confirmLabel={deleteButtonLabel(
            deleteMutation.isPending,
            "Delete tags"
          )}
          onConfirm={() => deleteMutation.mutate()}
        />
      </DialogContent>
    </Dialog>
  )
}
