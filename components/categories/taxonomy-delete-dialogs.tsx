"use client"

import { useMutation } from "@tanstack/react-query"
import { useMemo, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { deleteCategoryApi } from "@/lib/api/categories"
import { deleteTagApi } from "@/lib/api/tags"
import {
  type CategorySummary,
  type TagSummary,
} from "@/lib/api/types.generated"
import { DEFAULT_CATEGORY } from "@/lib/categories"
import { formatTxCount } from "@/lib/format"
import { buildBulkCategoryReplacementOptions } from "@/lib/taxonomy-list"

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

export function DeleteCategoryDialog({
  category: deletingCategory,
  categories,
  focus,
  onDeleted,
}: {
  category: CategorySummary
  categories: CategorySummary[]
} & { focus: EditorFocus } & { onDeleted: (id: string) => void }) {
  const [open, setOpen] = useState(true)
  const [replacementCategory, setReplacementCategory] =
    useState(DEFAULT_CATEGORY)
  const invalidate = useTaxonomyInvalidation("categories")
  const deleteCategoryMutation = useMutation({
    mutationFn: deleteCategoryApi,
    onSuccess: async () => {
      await invalidate()
      onDeleted(deletingCategory.id)
      setOpen(false)
    },
    onError: () => {
      void invalidate()
    },
  })

  const handleOpenChange = usePendingGuardedClose(
    deleteCategoryMutation.isPending,
    setOpen
  )
  const replacementItems = useMemo(() => {
    const items = [
      ...buildBulkCategoryReplacementOptions(categories, [deletingCategory.id]),
    ]
    if (
      replacementCategory &&
      !items.some((item) => item.value === replacementCategory)
    ) {
      items.push({ value: replacementCategory, label: replacementCategory })
    }
    return items
  }, [categories, deletingCategory, replacementCategory])

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent finalFocus={() => finalFocusFor(focus)}>
        <DialogHeader>
          <DialogTitle>Delete category</DialogTitle>
          <DialogDescription>
            {deletingCategory.transaction_count > 0
              ? `"${deletingCategory.name}" has ${formatTxCount(deletingCategory.transaction_count)}. Choose a replacement category before deleting.`
              : `Delete "${deletingCategory.name}"? Any matching rules or records will fall back to the selected replacement category.`}
          </DialogDescription>
        </DialogHeader>

        <DeleteDialogError
          error={deleteCategoryMutation.error}
          fallback="Failed to delete category."
        />

        <ReplacementCategorySelect
          options={replacementItems}
          value={replacementCategory}
          onValueChange={setReplacementCategory}
        />

        <DeleteDialogFooter
          isPending={deleteCategoryMutation.isPending}
          confirmDisabled={deleteCategoryMutation.isPending}
          confirmLabel={
            deleteCategoryMutation.isPending ? "Deleting…" : "Delete category"
          }
          onConfirm={() =>
            deleteCategoryMutation.mutate({
              id: deletingCategory.id,
              replaceWithCategory: replacementCategory,
            })
          }
        />
      </DialogContent>
    </Dialog>
  )
}

export function DeleteTagDialog({
  tag: deletingTag,
  focus,
  onDeleted,
}: { tag: TagSummary } & { focus: EditorFocus } & {
  onDeleted: (id: string) => void
}) {
  const [open, setOpen] = useState(true)
  const invalidate = useTaxonomyInvalidation("tags")
  const deleteTagMutation = useMutation({
    mutationFn: deleteTagApi,
    onSuccess: async () => {
      await invalidate()
      onDeleted(deletingTag.id)
      setOpen(false)
    },
    onError: () => {
      void invalidate()
    },
  })

  const handleOpenChange = usePendingGuardedClose(
    deleteTagMutation.isPending,
    setOpen
  )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent finalFocus={() => finalFocusFor(focus)}>
        <DialogHeader>
          <DialogTitle>Delete tag</DialogTitle>
          <DialogDescription>
            {deletingTag.transaction_count > 0
              ? `Delete tag "${deletingTag.name}"? It will be removed from ${formatTxCount(deletingTag.transaction_count)}, and those transactions will remain intact.`
              : `Delete tag "${deletingTag.name}"?`}
          </DialogDescription>
        </DialogHeader>

        <DeleteDialogError
          error={deleteTagMutation.error}
          fallback="Failed to delete tag."
        />

        <DeleteDialogFooter
          isPending={deleteTagMutation.isPending}
          confirmDisabled={deleteTagMutation.isPending}
          confirmLabel={
            deleteTagMutation.isPending ? "Deleting…" : "Delete tag"
          }
          onConfirm={() => deleteTagMutation.mutate(deletingTag.id)}
        />
      </DialogContent>
    </Dialog>
  )
}
