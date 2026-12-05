import type { AccountOption } from "@/lib/api/types.generated"
import { buildCategorySelectOptions } from "@/lib/categories"

export type FilterSelectItem = {
  value: string
  label: string
}

export function buildCategoryFilterItems(
  categories: readonly { name: string }[] | undefined,
  selectedCategory: string
): FilterSelectItem[] {
  return [
    { value: "", label: "All categories" },
    ...buildCategorySelectOptions(categories, selectedCategory),
  ]
}

export const UNTAGGED_TAG_FILTER = "__untagged__"

export function buildTagFilterItems(
  tags: readonly { name: string }[] | undefined,
  selectedTag: string
): FilterSelectItem[] {
  const items: FilterSelectItem[] = [
    { value: "", label: "All tags" },
    { value: UNTAGGED_TAG_FILTER, label: "Untagged" },
    ...(tags ?? []).map((t) => ({
      value: t.name,
      label: t.name,
    })),
  ]
  if (selectedTag && !items.some((item) => item.value === selectedTag)) {
    items.push({ value: selectedTag, label: selectedTag })
  }
  return items
}

export function buildAccountFilterItems(
  accounts: readonly Pick<AccountOption, "id" | "name">[],
  selectedAccountId: string,
  transactions: readonly {
    account_id?: string | null
    account_name?: string | null
  }[]
): FilterSelectItem[] {
  const baseItems: FilterSelectItem[] = [
    { value: "all", label: "All accounts" },
    { value: "unassigned", label: "Unassigned" },
    ...accounts.map((acct) => ({ value: acct.id, label: acct.name })),
  ]

  if (
    selectedAccountId === "all" ||
    selectedAccountId === "unassigned" ||
    baseItems.some((item) => item.value === selectedAccountId)
  ) {
    return baseItems
  }

  const missingAccountLabel =
    transactions.find(
      (tx) => tx.account_id === selectedAccountId && tx.account_name
    )?.account_name ?? "Account"

  return [
    ...baseItems,
    { value: selectedAccountId, label: missingAccountLabel },
  ]
}

export function resolveRangeSelectionIds(
  orderedIds: readonly string[],
  anchorId: string | null,
  targetId: string,
  shiftKey?: boolean
): string[] {
  if (shiftKey && anchorId) {
    const startIdx = orderedIds.indexOf(anchorId)
    const endIdx = orderedIds.indexOf(targetId)
    if (startIdx !== -1 && endIdx !== -1) {
      const [from, to] =
        startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx]
      return orderedIds.slice(from, to + 1)
    }
  }
  return [targetId]
}
