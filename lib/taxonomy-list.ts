import type { CategorySummary } from "@/lib/api/types.generated"
import { DEFAULT_CATEGORY, type SelectOption } from "@/lib/categories"

export type TaxonomyUsageFilter = "all" | "used" | "unused"

export type TaxonomyItemBase = {
  id: string
  name: string
  transaction_count: number
}

export type VisibleSelectionState = {
  hiddenSelectedCount: number
  allVisibleSelected: boolean
  someVisibleSelected: boolean
}

function matchesUsage(
  item: TaxonomyItemBase,
  usage: TaxonomyUsageFilter
): boolean {
  if (usage === "used") return item.transaction_count > 0
  if (usage === "unused") return item.transaction_count === 0
  return true
}

function matchesName(item: TaxonomyItemBase, normalizedQuery: string): boolean {
  return (
    normalizedQuery === "" ||
    item.name.toLowerCase().includes(normalizedQuery)
  )
}

export function filterTaxonomyItems<T extends TaxonomyItemBase>(
  items: readonly T[],
  query: string,
  usage: TaxonomyUsageFilter
): T[] {
  const normalizedQuery = query.trim().toLowerCase()
  return items.filter(
    (item) => matchesName(item, normalizedQuery) && matchesUsage(item, usage)
  )
}

export function computeVisibleSelectionState(
  selectedItems: readonly { id: string }[],
  visibleSelectableIds: readonly string[]
): VisibleSelectionState {
  const visible = new Set(visibleSelectableIds)
  const visibleSelectedCount = selectedItems.filter((item) =>
    visible.has(item.id)
  ).length
  const hasVisible = visibleSelectableIds.length > 0
  const allVisibleSelected =
    hasVisible && visibleSelectedCount === visibleSelectableIds.length
  return {
    hiddenSelectedCount: selectedItems.length - visibleSelectedCount,
    allVisibleSelected,
    someVisibleSelected: visibleSelectedCount > 0 && !allVisibleSelected,
  }
}

export type TaxonomyTab = "categories" | "tags"

export type TaxonomySelectionState = {
  tab: TaxonomyTab
  ids: string[]
}

const EMPTY_IDS: string[] = []

export function selectIdsForTab(
  selection: TaxonomySelectionState,
  tab: TaxonomyTab
): string[] {
  return selection.tab === tab ? selection.ids : EMPTY_IDS
}

export function applyScopedSelection(
  previous: TaxonomySelectionState,
  tab: TaxonomyTab,
  update: string[] | ((previous: string[]) => string[])
): TaxonomySelectionState {
  return {
    tab,
    ids: typeof update === "function" ? update(selectIdsForTab(previous, tab)) : update,
  }
}

export function pruneSelectionState(
  previous: TaxonomySelectionState,
  tab: TaxonomyTab,
  removedId: string
): TaxonomySelectionState {
  if (previous.tab !== tab) return previous
  const ids = pruneSelectedIds(previous.ids, removedId)
  return ids === previous.ids ? previous : { tab, ids }
}

type TaxonomyTabChange = {
  tab: TaxonomyTab
  q: ""
  usage: "all"
}

function isTaxonomyTab(value: string): value is TaxonomyTab {
  return value === "categories" || value === "tags"
}

export function resolveTaxonomyTabChange(
  currentTab: TaxonomyTab,
  value: string
): TaxonomyTabChange | null {
  if (!isTaxonomyTab(value)) return null
  if (value === currentTab) return null
  return { tab: value, q: "", usage: "all" }
}

export type TaxonomySectionState =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "empty" }
  | { status: "filtered-empty" }
  | { status: "ready" }

function resolveTaxonomySectionRestState(
  hasItems: boolean,
  visibleCount: number
): TaxonomySectionState {
  if (!hasItems) return { status: "empty" }
  if (visibleCount === 0) return { status: "filtered-empty" }
  return { status: "ready" }
}

export function resolveTaxonomySectionState(
  isLoading: boolean,
  isError: boolean,
  error: unknown,
  hasItems: boolean,
  visibleCount: number
): TaxonomySectionState {
  if (isError) return { status: "error", error }
  if (isLoading) return { status: "loading" }
  return resolveTaxonomySectionRestState(hasItems, visibleCount)
}

export function getVisibleSelectableIds<T extends TaxonomyItemBase>(
  items: readonly T[],
  isSelectable: (item: T) => boolean
): string[] {
  return items.filter(isSelectable).map((item) => item.id)
}

export function formatBulkSelectionLabel(
  selectedCount: number,
  hiddenSelectedCount: number
): string {
  if (hiddenSelectedCount > 0) {
    return `${selectedCount} selected (${hiddenSelectedCount} hidden)`
  }
  return `${selectedCount} selected`
}

export function shouldCloseBulkDialog(args: {
  itemCount: number
  isPending: boolean
  hasError: boolean
}): boolean {
  return (
    args.itemCount === 0 && !args.isPending && !args.hasError
  )
}

function addSelectedIds(
  selectedIds: readonly string[],
  targetIds: readonly string[]
): string[] {
  const result = [...selectedIds]
  const seen = new Set(selectedIds)
  for (const id of targetIds) {
    if (!seen.has(id)) {
      seen.add(id)
      result.push(id)
    }
  }
  return result
}

function removeSelectedIds(
  selectedIds: readonly string[],
  targetIds: readonly string[]
): string[] {
  const targets = new Set(targetIds)
  return selectedIds.filter((id) => !targets.has(id))
}

export function toggleSelectedIds(
  selectedIds: readonly string[],
  targetIds: readonly string[],
  checked: boolean
): string[] {
  if (checked) return addSelectedIds(selectedIds, targetIds)
  return removeSelectedIds(selectedIds, targetIds)
}

export function pruneSelectedIds(
  selectedIds: readonly string[],
  removedId: string
): string[] {
  if (!selectedIds.includes(removedId)) return selectedIds as string[]
  return removeSelectedIds(selectedIds, [removedId])
}

export function buildBulkCategoryReplacementOptions(
  categories: readonly Pick<CategorySummary, "id" | "name">[],
  selectedIds: readonly string[]
): SelectOption[] {
  const selected = new Set(selectedIds)
  const options = categories
    .filter((category) => !selected.has(category.id))
    .map((category) => ({ value: category.name, label: category.name }))
  if (options.some((option) => option.value === DEFAULT_CATEGORY)) {
    return options
  }
  return [
    ...options,
    { value: DEFAULT_CATEGORY, label: DEFAULT_CATEGORY },
  ]
}

export function resolveBulkReplacementValue(
  current: string,
  options: readonly SelectOption[]
): string {
  return options.some((option) => option.value === current)
    ? current
    : DEFAULT_CATEGORY
}
