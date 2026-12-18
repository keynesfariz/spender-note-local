"use client"

import { Trash2Icon } from "lucide-react"
import type { RefObject } from "react"

import { IconTooltip } from "@/components/icon-tooltip"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  formatBulkSelectionLabel,
  type TaxonomyUsageFilter,
  type VisibleSelectionState,
} from "@/lib/taxonomy-list"
import { cn } from "@/lib/utils"

const USAGE_OPTIONS: readonly {
  value: TaxonomyUsageFilter
  label: string
}[] = [
  { value: "all", label: "All" },
  { value: "used", label: "Used" },
  { value: "unused", label: "Unused" },
]

type TaxonomyToolbarProps = {
  search: string
  onSearchChange: (value: string) => void
  searchLabel: string
  searchPlaceholder: string
  usage: TaxonomyUsageFilter
  onUsageChange: (value: TaxonomyUsageFilter) => void
  isLoading: boolean
  visibleSelectableCount: number
  selectedCount: number
  selectionState: VisibleSelectionState
  onToggleSelectAllVisible: (checked: boolean) => void
  onClearSelection: () => void
  onDeleteSelected: () => void
  bulkDeleteButtonRef: RefObject<HTMLButtonElement | null>
  selectAllRef: RefObject<HTMLButtonElement | null>
  searchInputRef: RefObject<HTMLInputElement | null>
}

type SelectAllProps = Pick<
  TaxonomyToolbarProps,
  | "isLoading"
  | "visibleSelectableCount"
  | "selectionState"
  | "onToggleSelectAllVisible"
  | "selectAllRef"
>

function SelectAllVisibleCheckbox({
  isLoading,
  visibleSelectableCount,
  selectionState,
  onToggleSelectAllVisible,
  selectAllRef,
}: SelectAllProps) {
  return (
    <IconTooltip label="Select all visible">
      <Checkbox
        ref={selectAllRef}
        aria-label="Select all visible"
        className="ml-2"
        disabled={isLoading || visibleSelectableCount === 0}
        checked={selectionState.allVisibleSelected}
        indeterminate={selectionState.someVisibleSelected}
        onCheckedChange={(checked) =>
          onToggleSelectAllVisible(Boolean(checked))
        }
      />
    </IconTooltip>
  )
}

function UsageFilterGroup({
  usage,
  onUsageChange,
}: Pick<TaxonomyToolbarProps, "usage" | "onUsageChange">) {
  return (
    <div
      role="group"
      aria-label="Filter by usage"
      className="flex shrink-0 items-center gap-0.5"
    >
      {USAGE_OPTIONS.map((option) => (
        <Button
          key={option.value}
          type="button"
          size="xs"
          variant={usage === option.value ? "secondary" : "ghost"}
          aria-pressed={usage === option.value}
          onClick={() => onUsageChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  )
}

type DefaultSlotProps = Pick<
  TaxonomyToolbarProps,
  | "search"
  | "onSearchChange"
  | "searchLabel"
  | "searchPlaceholder"
  | "usage"
  | "onUsageChange"
  | "searchInputRef"
>

function TaxonomyDefaultSlot({
  search,
  onSearchChange,
  searchLabel,
  searchPlaceholder,
  usage,
  onUsageChange,
  searchInputRef,
}: DefaultSlotProps) {
  return (
    <>
      <span aria-hidden="true" className="h-4 w-px bg-border" />
      <div className="min-w-0 flex-[1_1_11rem]">
        <Input
          ref={searchInputRef}
          type="search"
          aria-label={searchLabel}
          placeholder={searchPlaceholder}
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
        />
      </div>
      <span aria-hidden="true" className="hidden h-4 w-px bg-border sm:block" />
      <UsageFilterGroup usage={usage} onUsageChange={onUsageChange} />
    </>
  )
}

type BulkSlotProps = Pick<
  TaxonomyToolbarProps,
  | "visibleSelectableCount"
  | "selectedCount"
  | "selectionState"
  | "onClearSelection"
  | "onDeleteSelected"
  | "bulkDeleteButtonRef"
  | "selectAllRef"
  | "searchInputRef"
>

function TaxonomyBulkSlot({
  visibleSelectableCount,
  selectedCount,
  selectionState,
  onClearSelection,
  onDeleteSelected,
  bulkDeleteButtonRef,
  selectAllRef,
  searchInputRef,
}: BulkSlotProps) {
  function focusAfterClear() {
    const target =
      visibleSelectableCount > 0 ? selectAllRef.current : searchInputRef.current
    target?.focus()
  }

  function handleClearSelection() {
    onClearSelection()
    requestAnimationFrame(focusAfterClear)
  }

  return (
    <>
      <span aria-hidden="true" className="h-4 w-px bg-border" />
      <span
        role="status"
        className="text-xs font-medium whitespace-nowrap text-foreground tabular-nums"
      >
        {formatBulkSelectionLabel(
          selectedCount,
          selectionState.hiddenSelectedCount
        )}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-9"
        onClick={handleClearSelection}
      >
        Clear
      </Button>
      <Button
        ref={bulkDeleteButtonRef}
        type="button"
        variant="destructive"
        size="sm"
        className="h-9"
        onClick={onDeleteSelected}
      >
        <Trash2Icon aria-hidden="true" />
        <span>Delete</span>
      </Button>
    </>
  )
}

export function TaxonomyToolbar(props: TaxonomyToolbarProps) {
  const {
    isLoading,
    visibleSelectableCount,
    selectionState,
    onToggleSelectAllVisible,
    selectAllRef,
    selectedCount,
  } = props

  return (
    <div
      className={cn(
        "transaction-list-toolbar flex min-h-11 flex-wrap items-center gap-2 rounded-4xl border border-border bg-card p-1",
        "**:data-[slot=input]:bg-transparent **:data-[slot=input]:not-focus-visible:border-transparent"
      )}
    >
      <SelectAllVisibleCheckbox
        isLoading={isLoading}
        visibleSelectableCount={visibleSelectableCount}
        selectionState={selectionState}
        onToggleSelectAllVisible={onToggleSelectAllVisible}
        selectAllRef={selectAllRef}
      />
      {selectedCount > 0 ? (
        <TaxonomyBulkSlot {...props} />
      ) : (
        <TaxonomyDefaultSlot {...props} />
      )}
    </div>
  )
}
