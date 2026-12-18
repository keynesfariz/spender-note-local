"use client"

import Link from "next/link"
import { memo } from "react"

import { buttonVariants } from "@/components/ui/button"
import { type TagSummary } from "@/lib/api/types.generated"
import { formatTxCount } from "@/lib/format"
import { cn } from "@/lib/utils"

import {
  ItemSelectCheckbox,
  TaxonomyMoreMenu,
} from "../categories/taxonomy-item-controls"

type TagPillFlowProps = {
  items: TagSummary[]
  selectedSet: ReadonlySet<string>
  onToggleItem: (id: string, checked: boolean, shiftKey: boolean) => void
  onEdit: (item: TagSummary, trigger: HTMLButtonElement | null) => void
  onDelete: (item: TagSummary, trigger: HTMLButtonElement | null) => void
}

type ItemHandlers = Pick<
  TagPillFlowProps,
  "onToggleItem" | "onEdit" | "onDelete"
>

const TagPill = memo(function TagPill({
  tag,
  isSelected,
  onToggleItem,
  onEdit,
  onDelete,
}: {
  tag: TagSummary
  isSelected: boolean
} & ItemHandlers) {
  return (
    <span
      className={cn(
        "flex max-w-full items-center gap-1.5 rounded-4xl bg-card px-2 py-1.5 ring-1 ring-foreground/10 select-none",
        isSelected && "bg-primary/5 ring-primary/50"
      )}
    >
      <ItemSelectCheckbox
        checked={isSelected}
        ariaLabel={`Select tag ${tag.name}`}
        onToggle={(checked, shiftKey) =>
          onToggleItem(tag.id, checked, shiftKey)
        }
      />
      <span title={tag.name} className="min-w-0 truncate text-sm font-medium">
        {tag.name}
      </span>
      <Link
        href={`/transactions?tag=${encodeURIComponent(tag.name)}&range=all`}
        className={buttonVariants({ variant: "ghost", size: "xs" })}
      >
        {formatTxCount(tag.transaction_count)}
      </Link>
      <TaxonomyMoreMenu
        ariaLabel={`More actions for ${tag.name}`}
        editLabel="Rename"
        triggerSize="icon-xs"
        onEdit={(trigger) => onEdit(tag, trigger)}
        onDelete={(trigger) => onDelete(tag, trigger)}
      />
    </span>
  )
})

export function TagPillFlow({
  items,
  selectedSet,
  onToggleItem,
  onEdit,
  onDelete,
}: TagPillFlowProps) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((tag) => (
        <TagPill
          key={tag.id}
          tag={tag}
          isSelected={selectedSet.has(tag.id)}
          onToggleItem={onToggleItem}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </div>
  )
}
