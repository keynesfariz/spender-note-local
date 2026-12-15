"use client"

import Link from "next/link"
import { memo } from "react"

import { DynamicIcon } from "@/components/dynamic-icon"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { type CategorySummary } from "@/lib/api/types.generated"
import { formatTxCount } from "@/lib/format"
import { cn } from "@/lib/utils"

import { ItemSelectCheckbox, TaxonomyMoreMenu } from "./taxonomy-item-controls"

type CategoryGridProps = {
  items: CategorySummary[]
  selectedSet: ReadonlySet<string>
  onToggleItem: (id: string, checked: boolean, shiftKey: boolean) => void
  onEdit: (item: CategorySummary, trigger: HTMLButtonElement | null) => void
  onDelete: (
    item: CategorySummary,
    trigger: HTMLButtonElement | null
  ) => void
}

type ItemHandlers = Pick<CategoryGridProps, "onToggleItem" | "onEdit" | "onDelete">

function CategoryCardLeading({
  category,
  isSelected,
  onToggleItem,
}: {
  category: CategorySummary
  isSelected: boolean
} & Pick<ItemHandlers, "onToggleItem">) {
  if (category.is_system === 1) return null

  return (
    <ItemSelectCheckbox
      checked={isSelected}
      ariaLabel={`Select category ${category.name}`}
      onToggle={(checked, shiftKey) =>
        onToggleItem(category.id, checked, shiftKey)
      }
    />
  )
}

function CategoryCardActions({
  category,
  onEdit,
  onDelete,
}: { category: CategorySummary } & Pick<ItemHandlers, "onEdit" | "onDelete">) {
  if (category.is_system === 1) {
    return <Badge variant="secondary">System default</Badge>
  }
  return (
    <TaxonomyMoreMenu
      ariaLabel={`More actions for ${category.name}`}
      editLabel="Edit"
      triggerSize="icon-sm"
      onEdit={(trigger) => onEdit(category, trigger)}
      onDelete={(trigger) => onDelete(category, trigger)}
    />
  )
}

const CategoryCard = memo(function CategoryCard({
  category,
  isSelected,
  onToggleItem,
  onEdit,
  onDelete,
}: {
  category: CategorySummary
  isSelected: boolean
} & ItemHandlers) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-2xl bg-card p-3 ring-1 ring-foreground/10",
        isSelected && "bg-primary/5 ring-primary/50"
      )}
    >
      <div className="flex items-center gap-2 select-none">
        <CategoryCardLeading
          category={category}
          isSelected={isSelected}
          onToggleItem={onToggleItem}
        />
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted/40 ring-1 ring-foreground/10">
          <DynamicIcon name={category.icon} className="size-4" />
        </span>
        <span
          title={category.name}
          className="min-w-0 flex-1 truncate font-medium text-foreground"
        >
          {category.name}
        </span>
        <CategoryCardActions
          category={category}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </div>
      <div className="flex">
        <Link
          href={`/transactions?category=${encodeURIComponent(category.name)}&range=all`}
          className={buttonVariants({ variant: "ghost", size: "xs" })}
        >
          {formatTxCount(category.transaction_count)}
        </Link>
      </div>
    </div>
  )
})

export function CategoryGrid({
  items,
  selectedSet,
  onToggleItem,
  onEdit,
  onDelete,
}: CategoryGridProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((category) => (
        <CategoryCard
          key={category.id}
          category={category}
          isSelected={selectedSet.has(category.id)}
          onToggleItem={onToggleItem}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </div>
  )
}
