"use client"

import type { RefObject } from "react"

import {
  type CategorySummary,
  type TagSummary,
} from "@/lib/api/types.generated"

import {
  BulkDeleteCategoriesDialog,
  BulkDeleteTagsDialog,
} from "./bulk-delete-dialogs"
import { CategoryEditor } from "./category-editor"
import {
  DeleteCategoryDialog,
  DeleteTagDialog,
} from "./taxonomy-delete-dialogs"
import { TagEditor } from "../tags/tag-editor"

export type TaxonomyOperation =
  | {
      kind: "edit-category"
      item: CategorySummary | null
      trigger: HTMLButtonElement | null
    }
  | {
      kind: "edit-tag"
      item: TagSummary | null
      trigger: HTMLButtonElement | null
    }
  | {
      kind: "delete-category"
      item: CategorySummary
      trigger: HTMLButtonElement | null
    }
  | {
      kind: "delete-tag"
      item: TagSummary
      trigger: HTMLButtonElement | null
    }
  | {
      kind: "bulk-delete-categories"
      selectedIds: readonly string[]
      trigger: HTMLButtonElement | null
    }
  | {
      kind: "bulk-delete-tags"
      selectedIds: readonly string[]
      trigger: HTMLButtonElement | null
    }

export type KeyedOperation = TaxonomyOperation & { key: number }

type FallbackRefs = {
  category: RefObject<HTMLButtonElement | null>
  tag: RefObject<HTMLButtonElement | null>
}

export type OperationDialogProps = {
  categories: CategorySummary[]
  tags: TagSummary[]
  fallbacks: FallbackRefs
  onCategoryDeleted: (id: string) => void
  onTagDeleted: (id: string) => void
  onBulkCategoriesCompleted: () => void
  onBulkTagsCompleted: () => void
}

function isEditOperation(
  operation: KeyedOperation
): operation is Extract<
  KeyedOperation,
  { kind: "edit-category" | "edit-tag" }
> {
  return operation.kind === "edit-category" || operation.kind === "edit-tag"
}

function isSingleDeleteOperation(
  operation: KeyedOperation
): operation is Extract<
  KeyedOperation,
  { kind: "delete-category" | "delete-tag" }
> {
  return operation.kind === "delete-category" || operation.kind === "delete-tag"
}

type EditOperation = Extract<
  KeyedOperation,
  { kind: "edit-category" | "edit-tag" }
>
type SingleDeleteOperation = Extract<
  KeyedOperation,
  { kind: "delete-category" | "delete-tag" }
>
type BulkDeleteOperation = Extract<
  KeyedOperation,
  { kind: "bulk-delete-categories" | "bulk-delete-tags" }
>

function EditOperationDialog({
  operation,
  fallbacks,
}: {
  operation: EditOperation
  fallbacks: FallbackRefs
}) {
  if (operation.kind === "edit-category") {
    return (
      <CategoryEditor
        key={operation.key}
        category={operation.item}
        focus={{ trigger: operation.trigger, fallback: fallbacks.category }}
      />
    )
  }
  return (
    <TagEditor
      key={operation.key}
      tag={operation.item}
      focus={{ trigger: operation.trigger, fallback: fallbacks.tag }}
    />
  )
}

function SingleDeleteOperationDialog({
  operation,
  categories,
  fallbacks,
  onCategoryDeleted,
  onTagDeleted,
}: {
  operation: SingleDeleteOperation
  categories: CategorySummary[]
} & Pick<
  OperationDialogProps,
  "fallbacks" | "onCategoryDeleted" | "onTagDeleted"
>) {
  if (operation.kind === "delete-category") {
    return (
      <DeleteCategoryDialog
        key={operation.key}
        category={operation.item}
        categories={categories}
        focus={{ trigger: operation.trigger, fallback: fallbacks.category }}
        onDeleted={onCategoryDeleted}
      />
    )
  }
  return (
    <DeleteTagDialog
      key={operation.key}
      tag={operation.item}
      focus={{ trigger: operation.trigger, fallback: fallbacks.tag }}
      onDeleted={onTagDeleted}
    />
  )
}

function BulkDeleteOperationDialog({
  operation,
  categories,
  tags,
  fallbacks,
  onBulkCategoriesCompleted,
  onBulkTagsCompleted,
}: {
  operation: BulkDeleteOperation
  categories: CategorySummary[]
  tags: TagSummary[]
} & Pick<
  OperationDialogProps,
  "fallbacks" | "onBulkCategoriesCompleted" | "onBulkTagsCompleted"
>) {
  if (operation.kind === "bulk-delete-categories") {
    return (
      <BulkDeleteCategoriesDialog
        key={operation.key}
        selectedIds={operation.selectedIds}
        categories={categories}
        focus={{ trigger: operation.trigger, fallback: fallbacks.category }}
        onCompleted={onBulkCategoriesCompleted}
      />
    )
  }
  return (
    <BulkDeleteTagsDialog
      key={operation.key}
      selectedIds={operation.selectedIds}
      tags={tags}
      focus={{ trigger: operation.trigger, fallback: fallbacks.tag }}
      onCompleted={onBulkTagsCompleted}
    />
  )
}

export function TaxonomyOperationDialog({
  operation,
  ...props
}: { operation: KeyedOperation | null } & OperationDialogProps) {
  if (!operation) return null
  if (isEditOperation(operation)) {
    return (
      <EditOperationDialog operation={operation} fallbacks={props.fallbacks} />
    )
  }
  if (isSingleDeleteOperation(operation)) {
    return (
      <SingleDeleteOperationDialog
        operation={operation}
        categories={props.categories}
        fallbacks={props.fallbacks}
        onCategoryDeleted={props.onCategoryDeleted}
        onTagDeleted={props.onTagDeleted}
      />
    )
  }
  return (
    <BulkDeleteOperationDialog
      operation={operation}
      categories={props.categories}
      tags={props.tags}
      fallbacks={props.fallbacks}
      onBulkCategoriesCompleted={props.onBulkCategoriesCompleted}
      onBulkTagsCompleted={props.onBulkTagsCompleted}
    />
  )
}
