import { RotateCcwIcon, SlidersHorizontalIcon } from "lucide-react"
import { useEffect, useRef } from "react"
import { DynamicIcon } from "@/components/dynamic-icon"
import { DebouncedSearchInput } from "@/components/debounced-search-input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import type { TransactionSort } from "@/lib/api/transactions"
import type { TransactionSourceFilter } from "@/lib/transaction-ledger"

export type { TransactionSourceFilter }

type TransactionKindFilter = "expense" | "income" | "transfer"
type TypeSelectValue = "all" | TransactionKindFilter

const TRANSACTION_TYPE_OPTIONS: readonly {
  value: TypeSelectValue
  label: string
}[] = [
  { value: "all", label: "All types" },
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
]

const TRANSACTION_SORT_OPTIONS: readonly {
  value: TransactionSort
  label: string
}[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "amount_desc", label: "Largest amount" },
  { value: "amount_asc", label: "Smallest amount" },
]

const TRANSACTION_SOURCE_OPTIONS: readonly {
  value: TransactionSourceFilter
  label: string
}[] = [
  { value: "all", label: "All sources" },
  { value: "gmail", label: "Gmail" },
  { value: "manual", label: "Manual" },
]

type TransactionListFilterValues = {
  search: string
  searchResetKey: number
  category: string
  tag: string
  accountId: string
  source: TransactionSourceFilter
  type: TransactionKindFilter | null
  sort: TransactionSort
  unreviewedOnly: boolean
}

type TransactionListFilterOptions = {
  categoryFilterItems: { value: string; label: string }[]
  tagFilterItems: { value: string; label: string }[]
  accountFilterItems: { value: string; label: string }[]
  categoryIconMap: ReadonlyMap<string, string>
}

type TransactionListFilterActions = {
  onSearchChange: (value: string) => void
  onCategoryChange: (value: string) => void
  onTagChange: (value: string) => void
  onAccountIdChange: (value: string) => void
  onSourceChange: (value: TransactionSourceFilter) => void
  onTypeChange: (value: TransactionKindFilter | null) => void
  onSortChange: (value: TransactionSort) => void
  onResetFilters: () => void
}

function isEditableElement(element: Element | null): boolean {
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  ) {
    return true
  }
  return element instanceof HTMLElement && element.isContentEditable
}

function hasModifierKey(event: KeyboardEvent): boolean {
  return event.metaKey || event.ctrlKey || event.altKey
}

function useSearchSlashShortcut(
  searchWrapRef: React.RefObject<HTMLDivElement | null>
) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "/" || hasModifierKey(e)) return
      if (isEditableElement(document.activeElement)) return
      const input = searchWrapRef.current?.querySelector("input")
      if (input) {
        e.preventDefault()
        input.focus()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [searchWrapRef])
}

function countExtraFilters(
  tag: string,
  accountId: string,
  source: TransactionSourceFilter
): number {
  return (
    (tag ? 1 : 0) + (accountId !== "all" ? 1 : 0) + (source !== "all" ? 1 : 0)
  )
}

function CategoryFilterSelect({
  items,
  value,
  categoryIconMap,
  onChange,
}: {
  items: { value: string; label: string }[]
  value: string
  categoryIconMap: ReadonlyMap<string, string>
  onChange: (value: string) => void
}) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(nextValue) => onChange(nextValue ?? "")}
    >
      <SelectTrigger
        className="w-36 border-transparent bg-transparent shadow-none"
        aria-label="Filter by category"
      >
        <SelectValue placeholder="All categories" />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.value === "" ? (
              item.label
            ) : (
              <span className="flex items-center gap-2">
                <DynamicIcon
                  name={categoryIconMap.get(item.value)}
                  className="size-3.5 text-muted-foreground"
                />
                <span>{item.label}</span>
              </span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ExtraFiltersPopover({
  extraFilterCount,
  tag,
  accountId,
  source,
  tagFilterItems,
  accountFilterItems,
  onTagChange,
  onAccountIdChange,
  onSourceChange,
}: {
  extraFilterCount: number
  tag: string
  accountId: string
  source: TransactionSourceFilter
  tagFilterItems: { value: string; label: string }[]
  accountFilterItems: { value: string; label: string }[]
  onTagChange: (value: string) => void
  onAccountIdChange: (value: string) => void
  onSourceChange: (value: TransactionSourceFilter) => void
}) {
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" variant="ghost" />}>
        <SlidersHorizontalIcon className="size-4" aria-hidden="true" />
        <span>Filters</span>
        {extraFilterCount > 0 && (
          <Badge variant="secondary" className="tabular-nums">
            {extraFilterCount}
          </Badge>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3 p-4">
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Tag</span>
          <PlainTransactionFilter
            items={tagFilterItems}
            value={tag}
            onValueChange={(value) => onTagChange(value ?? "")}
            label="Filter by tag"
            placeholder="All tags"
          />
        </div>
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            Account
          </span>
          <PlainTransactionFilter
            items={accountFilterItems}
            value={accountId}
            onValueChange={(value) => onAccountIdChange(value ?? "all")}
            label="Filter by account"
            placeholder="All accounts"
          />
        </div>
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            Source
          </span>
          <PlainTransactionFilter
            items={TRANSACTION_SOURCE_OPTIONS}
            value={source}
            onValueChange={(value) => onSourceChange(value ?? "all")}
            label="Filter by source"
            placeholder="All sources"
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function hasActiveToolbarControls(
  values: TransactionListFilterValues,
  extraFilterCount: number
): boolean {
  return [
    values.search,
    values.category,
    values.type,
    values.sort !== "newest",
    extraFilterCount > 0,
    values.unreviewedOnly,
  ].some(Boolean)
}

export function TransactionListFilters({
  values,
  options,
  actions,
}: {
  values: TransactionListFilterValues
  options: TransactionListFilterOptions
  actions: TransactionListFilterActions
}) {
  const searchWrapRef = useRef<HTMLDivElement>(null)
  useSearchSlashShortcut(searchWrapRef)

  const extraFilterCount = countExtraFilters(
    values.tag,
    values.accountId,
    values.source
  )
  const showReset = hasActiveToolbarControls(values, extraFilterCount)
  const typeSelectValue: TypeSelectValue = values.type ?? "all"

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div ref={searchWrapRef} className="min-w-40 flex-1">
        <DebouncedSearchInput
          key={values.searchResetKey}
          label="Search transactions"
          placeholder="Search remarks or notes… (press /)"
          value={values.search}
          onSearch={actions.onSearchChange}
        />
      </div>

      <InlineTransactionSelect
        items={TRANSACTION_TYPE_OPTIONS}
        value={typeSelectValue}
        onValueChange={(next) =>
          actions.onTypeChange(!next || next === "all" ? null : next)
        }
        label="Filter by type"
        placeholder="All types"
        triggerClassName="w-28"
      />

      <CategoryFilterSelect
        items={options.categoryFilterItems}
        value={values.category}
        categoryIconMap={options.categoryIconMap}
        onChange={actions.onCategoryChange}
      />

      <InlineTransactionSelect
        items={TRANSACTION_SORT_OPTIONS}
        value={values.sort}
        onValueChange={(next) => actions.onSortChange(next ?? "newest")}
        label="Sort transactions"
        placeholder="Newest first"
        triggerClassName="w-36"
      />

      <ExtraFiltersPopover
        extraFilterCount={extraFilterCount}
        tag={values.tag}
        accountId={values.accountId}
        source={values.source}
        tagFilterItems={options.tagFilterItems}
        accountFilterItems={options.accountFilterItems}
        onTagChange={actions.onTagChange}
        onAccountIdChange={actions.onAccountIdChange}
        onSourceChange={actions.onSourceChange}
      />

      {showReset && (
        <Button type="button" variant="ghost" onClick={actions.onResetFilters}>
          <RotateCcwIcon aria-hidden="true" />
          Reset
        </Button>
      )}
    </div>
  )
}

function InlineTransactionSelect<Value extends string>({
  items,
  value,
  onValueChange,
  label,
  placeholder,
  triggerClassName,
}: {
  items: readonly { value: Value; label: string }[]
  value: Value
  onValueChange: (value: Value | null) => void
  label: string
  placeholder: string
  triggerClassName: string
}) {
  return (
    <Select items={items} value={value} onValueChange={onValueChange}>
      <SelectTrigger
        className={`${triggerClassName} border-transparent bg-transparent shadow-none`}
        aria-label={label}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function PlainTransactionFilter<Value extends string>({
  items,
  value,
  onValueChange,
  label,
  placeholder,
}: {
  items: readonly { value: Value; label: string }[]
  value: Value
  onValueChange: (value: Value | null) => void
  label: string
  placeholder: string
}) {
  return (
    <Select items={items} value={value} onValueChange={onValueChange}>
      <SelectTrigger className="w-full" aria-label={label}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
