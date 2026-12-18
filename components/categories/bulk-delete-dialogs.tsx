"use client"

import { useMutation } from "@tanstack/react-query"
import { useEffect, useMemo, useState, type ReactNode } from "react"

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

type BulkDeleteProps = {
  selectedIds: readonly string[]
  focus: EditorFocus
  onCompleted: () => void
}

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

function totalTransactionCount(
  items: readonly Pick<TaxonomyItemBase, "transaction_count">[]
): number {
  return items.reduce((sum, item) => sum + item.transaction_count, 0)
}

function BulkDeleteDialog({
  kind,
  items,
  title,
  description,
  focus,
  mutationFn,
  onCompleted,
  children,
}: {
  kind: "categories" | "tags"
  items: readonly TaxonomyItemBase[]
  title: string
  description: string
  focus: EditorFocus
  mutationFn: () => Promise<unknown>
  onCompleted: () => void
  children?: (isPending: boolean) => ReactNode
}) {
  const [open, setOpen] = useState(true)
  const invalidate = useTaxonomyInvalidation(kind)
  const { mutate, isPending, error } = useMutation({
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
  const handleOpenChange = usePendingGuardedClose(isPending, setOpen)
  useCloseWhenEmpty(items.length, setOpen, isPending, error != null)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent finalFocus={() => finalFocusFor(focus)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <SelectedNamesList items={items} />
        <DeleteDialogError
          error={error}
          fallback={`Failed to delete ${kind}.`}
        />
        {children?.(isPending)}
        <DeleteDialogFooter
          isPending={isPending}
          confirmDisabled={isPending || items.length === 0}
          confirmLabel={isPending ? "Deleting…" : `Delete ${kind}`}
          onConfirm={() => mutate()}
        />
      </DialogContent>
    </Dialog>
  )
}

function SelectedNamesList({ items }: { items: readonly TaxonomyItemBase[] }) {
  return (
    <ul className="max-h-40 space-y-1 overflow-y-auto rounded-2xl bg-muted/40 p-3 text-sm">
      {items.map(({ id, name }) => (
        <li key={id} className="truncate">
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
}: BulkDeleteProps & { categories: CategorySummary[] }) {
  const [replacementCategory, setReplacementCategory] =
    useState(DEFAULT_CATEGORY)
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

  return (
    <BulkDeleteDialog
      kind="categories"
      items={snapshot}
      title={categoryDeleteTitle(snapshot.length)}
      description={categoryImpactText(totalTransactions, resolvedReplacement)}
      focus={focus}
      onCompleted={onCompleted}
      mutationFn={() =>
        deleteCategoriesApi({
          categoryIds: snapshot.map((category) => category.id),
          replaceWithCategory: resolvedReplacement,
        })
      }
    >
      {(isPending) => (
        <ReplacementCategorySelect
          options={frozenOptions}
          value={resolvedReplacement}
          onValueChange={setReplacementCategory}
          disabled={isPending}
        />
      )}
    </BulkDeleteDialog>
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
}: BulkDeleteProps & { tags: TagSummary[] }) {
  const [snapshot] = useState(() =>
    selectSelectedTransactions(tags, selectedIds)
  )

  const totalAssignments = useMemo(
    () => totalTransactionCount(snapshot),
    [snapshot]
  )
  const impactText = tagImpactText(snapshot.length, totalAssignments)

  return (
    <BulkDeleteDialog
      kind="tags"
      items={snapshot}
      title={tagDeleteTitle(snapshot.length)}
      description={impactText || "This cannot be undone."}
      focus={focus}
      onCompleted={onCompleted}
      mutationFn={() => deleteTagsApi(snapshot.map((tag) => tag.id))}
    />
  )
}
