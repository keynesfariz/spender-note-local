"use client"

import { PlusIcon } from "lucide-react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  type CategorySummary,
  type TagSummary,
} from "@/lib/api/types.generated"
import { getErrorMessage } from "@/lib/errors"
import {
  computeVisibleSelectionState,
  filterTaxonomyItems,
  getVisibleSelectableIds,
  resolveTaxonomySectionState,
  toggleSelectedIds,
  type TaxonomyItemBase,
  type TaxonomySectionState,
  type TaxonomyUsageFilter,
  type VisibleSelectionState,
} from "@/lib/taxonomy-list"
import { selectSelectedTransactions } from "@/lib/transaction-ledger"
import { resolveRangeSelectionIds } from "@/lib/transaction-list"

import { TagPillFlow } from "../tags/tag-pill-flow"
import { CategoryGrid } from "./category-grid"
import { TaxonomyToolbar } from "./taxonomy-toolbar"

function TaxonomyListError({
  error,
  fallback,
}: {
  error: unknown
  fallback: string
}) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{getErrorMessage(error, fallback)}</AlertDescription>
    </Alert>
  )
}

function CategoryGridSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 5 }).map((_, idx) => (
        <Skeleton key={idx} className="h-24 w-full rounded-2xl" />
      ))}
    </div>
  )
}

function TagPillSkeleton() {
  return (
    <div className="flex flex-wrap gap-2">
      {Array.from({ length: 4 }).map((_, idx) => (
        <Skeleton key={idx} className="h-8 w-24 rounded-4xl" />
      ))}
    </div>
  )
}

function FilteredTaxonomyEmpty({
  onClearFilters,
}: {
  onClearFilters: () => void
}) {
  return (
    <Card>
      <CardContent className="py-10 text-center">
        <p className="text-sm text-muted-foreground">
          No items match the current filters.
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-4"
          onClick={onClearFilters}
        >
          Clear filters
        </Button>
      </CardContent>
    </Card>
  )
}

function CategoriesEmptyState() {
  return (
    <Card>
      <CardContent className="py-10 text-center">
        <p className="text-sm text-muted-foreground">No categories found.</p>
      </CardContent>
    </Card>
  )
}

function TagsEmptyState({
  onCreateTag,
}: {
  onCreateTag: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  return (
    <Card>
      <CardContent className="py-10 text-center">
        <p className="text-sm font-medium text-foreground">No tags yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Create a tag here or add one inline while creating or editing a
          transaction.
        </p>
        <Button
          type="button"
          size="sm"
          className="mt-4"
          aria-haspopup="dialog"
          onClick={onCreateTag}
        >
          <PlusIcon className="mr-1.5 size-4" />
          New tag
        </Button>
      </CardContent>
    </Card>
  )
}

function TaxonomySectionContent({
  state,
  skeleton,
  filteredEmpty,
  children,
}: {
  state: TaxonomySectionState
  skeleton: ReactNode
  filteredEmpty: ReactNode
  children: ReactNode
}) {
  if (state.status === "loading") return <>{skeleton}</>
  if (state.status === "filtered-empty") return <>{filteredEmpty}</>
  return <>{children}</>
}

function TaxonomySection({
  state,
  errorFallback,
  toolbar,
  skeleton,
  filteredEmpty,
  emptyNode,
  children,
}: {
  state: TaxonomySectionState
  errorFallback: string
  toolbar: ReactNode
  skeleton: ReactNode
  filteredEmpty: ReactNode
  emptyNode: ReactNode
  children: ReactNode
}) {
  if (state.status === "error") {
    return <TaxonomyListError error={state.error} fallback={errorFallback} />
  }
  if (state.status === "empty") return <>{emptyNode}</>
  return (
    <div className="space-y-4">
      {toolbar}
      <TaxonomySectionContent
        state={state}
        skeleton={skeleton}
        filteredEmpty={filteredEmpty}
      >
        {children}
      </TaxonomySectionContent>
    </div>
  )
}

type TaxonomySectionSharedProps = {
  isLoading: boolean
  isError: boolean
  error: unknown
  search: string
  onSearchChange: (value: string) => void
  usage: TaxonomyUsageFilter
  onUsageChange: (value: TaxonomyUsageFilter) => void
  onClearFilters: () => void
  selectedIds: readonly string[]
  onSelectedIdsChange: Dispatch<SetStateAction<string[]>>
  lastClickedIdRef: RefObject<string | null>
  bulkDeleteButtonRef: RefObject<HTMLButtonElement | null>
  selectAllRef: RefObject<HTMLButtonElement | null>
  searchInputRef: RefObject<HTMLInputElement | null>
}

type TaxonomySectionModel<T extends TaxonomyItemBase> = {
  visibleItems: T[]
  visibleSelectableIds: string[]
  selectedItems: T[]
  selectedSet: ReadonlySet<string>
  selectionState: VisibleSelectionState
  handleToggleItem: (id: string, checked: boolean, shiftKey: boolean) => void
  handleToggleSelectAllVisible: (checked: boolean) => void
  handleClearSelection: () => void
}

function useTaxonomySectionModel<T extends TaxonomyItemBase>(
  items: readonly T[],
  props: TaxonomySectionSharedProps,
  isSelectable: (item: T) => boolean
): TaxonomySectionModel<T> {
  const { search, usage, selectedIds, onSelectedIdsChange, lastClickedIdRef } =
    props

  const visibleItems = useMemo(
    () => filterTaxonomyItems(items, search, usage),
    [items, search, usage]
  )
  const visibleSelectableIds = useMemo(
    () => getVisibleSelectableIds(visibleItems, isSelectable),
    [visibleItems, isSelectable]
  )
  const visibleSelectableIdsRef = useRef(visibleSelectableIds)
  useEffect(() => {
    visibleSelectableIdsRef.current = visibleSelectableIds
  }, [visibleSelectableIds])

  const selectedItems = useMemo(
    () => selectSelectedTransactions(items, selectedIds),
    [items, selectedIds]
  )
  const selectedSet = useMemo(
    () => new Set(selectedItems.map((item) => item.id)),
    [selectedItems]
  )
  const selectionState = useMemo(
    () => computeVisibleSelectionState(selectedItems, visibleSelectableIds),
    [selectedItems, visibleSelectableIds]
  )

  const handleToggleItem = useCallback(
    (id: string, checked: boolean, shiftKey: boolean) => {
      const targetIds = resolveRangeSelectionIds(
        visibleSelectableIdsRef.current,
        lastClickedIdRef.current,
        id,
        shiftKey
      )
      onSelectedIdsChange((previous) =>
        toggleSelectedIds(previous, targetIds, checked)
      )
      lastClickedIdRef.current = id
    },
    [lastClickedIdRef, onSelectedIdsChange]
  )
  const handleToggleSelectAllVisible = useCallback(
    (checked: boolean) => {
      onSelectedIdsChange((previous) =>
        toggleSelectedIds(previous, visibleSelectableIdsRef.current, checked)
      )
    },
    [onSelectedIdsChange]
  )
  const handleClearSelection = useCallback(() => {
    onSelectedIdsChange([])
    lastClickedIdRef.current = null
  }, [lastClickedIdRef, onSelectedIdsChange])

  return {
    visibleItems,
    visibleSelectableIds,
    selectedItems,
    selectedSet,
    selectionState,
    handleToggleItem,
    handleToggleSelectAllVisible,
    handleClearSelection,
  }
}

type TaxonomySectionShellProps<T extends TaxonomyItemBase> = {
  items: readonly T[]
  model: TaxonomySectionModel<T>
  shared: TaxonomySectionSharedProps
  searchLabel: string
  searchPlaceholder: string
  errorFallback: string
  skeleton: ReactNode
  emptyNode: ReactNode
  onOpenBulkDelete: (ids: readonly string[]) => void
  children: ReactNode
}

function TaxonomySectionShell<T extends TaxonomyItemBase>(
  props: TaxonomySectionShellProps<T>
) {
  const { items, model, shared } = props
  const sectionState = resolveTaxonomySectionState(
    shared.isLoading,
    shared.isError,
    shared.error,
    items.length > 0,
    model.visibleItems.length
  )

  return (
    <TaxonomySection
      state={sectionState}
      errorFallback={props.errorFallback}
      skeleton={props.skeleton}
      filteredEmpty={
        <FilteredTaxonomyEmpty onClearFilters={shared.onClearFilters} />
      }
      emptyNode={props.emptyNode}
      toolbar={
        <TaxonomyToolbar
          search={shared.search}
          onSearchChange={shared.onSearchChange}
          searchLabel={props.searchLabel}
          searchPlaceholder={props.searchPlaceholder}
          usage={shared.usage}
          onUsageChange={shared.onUsageChange}
          isLoading={shared.isLoading}
          visibleSelectableCount={model.visibleSelectableIds.length}
          selectedCount={model.selectedItems.length}
          selectionState={model.selectionState}
          onToggleSelectAllVisible={model.handleToggleSelectAllVisible}
          onClearSelection={model.handleClearSelection}
          onDeleteSelected={() =>
            props.onOpenBulkDelete(model.selectedItems.map((item) => item.id))
          }
          bulkDeleteButtonRef={shared.bulkDeleteButtonRef}
          selectAllRef={shared.selectAllRef}
          searchInputRef={shared.searchInputRef}
        />
      }
    >
      {props.children}
    </TaxonomySection>
  )
}

type CategoriesTabSectionProps = TaxonomySectionSharedProps & {
  items: CategorySummary[]
  onEdit: (item: CategorySummary, trigger: HTMLButtonElement | null) => void
  onDelete: (item: CategorySummary, trigger: HTMLButtonElement | null) => void
  onOpenBulkDelete: (ids: readonly string[]) => void
}

const isSelectableCategory = (category: CategorySummary) =>
  category.is_system !== 1

const isSelectableTag = () => true

export function CategoriesTabSection(props: CategoriesTabSectionProps) {
  const model = useTaxonomySectionModel(
    props.items,
    props,
    isSelectableCategory
  )

  return (
    <TaxonomySectionShell
      items={props.items}
      model={model}
      shared={props}
      searchLabel="Search categories"
      searchPlaceholder="Search categories…"
      errorFallback="Unable to load categories."
      skeleton={<CategoryGridSkeleton />}
      emptyNode={<CategoriesEmptyState />}
      onOpenBulkDelete={props.onOpenBulkDelete}
    >
      <CategoryGrid
        items={model.visibleItems}
        selectedSet={model.selectedSet}
        onToggleItem={model.handleToggleItem}
        onEdit={props.onEdit}
        onDelete={props.onDelete}
      />
    </TaxonomySectionShell>
  )
}

type TagsTabSectionProps = TaxonomySectionSharedProps & {
  items: TagSummary[]
  onEdit: (item: TagSummary, trigger: HTMLButtonElement | null) => void
  onDelete: (item: TagSummary, trigger: HTMLButtonElement | null) => void
  onOpenBulkDelete: (ids: readonly string[]) => void
  onCreateTag: (event: MouseEvent<HTMLButtonElement>) => void
}

export function TagsTabSection(props: TagsTabSectionProps) {
  const model = useTaxonomySectionModel(props.items, props, isSelectableTag)

  return (
    <TaxonomySectionShell
      items={props.items}
      model={model}
      shared={props}
      searchLabel="Search tags"
      searchPlaceholder="Search tags…"
      errorFallback="Unable to load tags."
      skeleton={<TagPillSkeleton />}
      emptyNode={<TagsEmptyState onCreateTag={props.onCreateTag} />}
      onOpenBulkDelete={props.onOpenBulkDelete}
    >
      <TagPillFlow
        items={model.visibleItems}
        selectedSet={model.selectedSet}
        onToggleItem={model.handleToggleItem}
        onEdit={props.onEdit}
        onDelete={props.onDelete}
      />
    </TaxonomySectionShell>
  )
}
