import { yearMonthToDateRange } from "@/lib/format"

export const MONTH_OPTIONS = [
  { value: "01", label: "January" },
  { value: "02", label: "February" },
  { value: "03", label: "March" },
  { value: "04", label: "April" },
  { value: "05", label: "May" },
  { value: "06", label: "June" },
  { value: "07", label: "July" },
  { value: "08", label: "August" },
  { value: "09", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
]

export type DashboardFlowMode = "net" | "expenses" | "incomes"

export const DEFAULT_DASHBOARD_FLOW_MODE: DashboardFlowMode = "expenses"

export const DASHBOARD_FLOW_MODES: readonly {
  value: DashboardFlowMode
  label: string
}[] = [
  { value: "net", label: "Net" },
  { value: "expenses", label: "Expenses" },
  { value: "incomes", label: "Incomes" },
]

export type TransactionsHrefOverrides = {
  category?: string
  tag?: string
  accountId?: string
}

export function parseYearMonth(yearMonth: string): {
  year: string
  month: string
} {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim())
  if (!match) return { year: "", month: "" }
  return { year: match[1], month: match[2] }
}

export function formatDayTick(date: string): string {
  const day = Number(date.slice(8, 10))
  return Number.isNaN(day) ? date : String(day)
}

export function buildYearOptions(activeYear: string): string[] {
  const center = /^\d{4}$/.test(activeYear)
    ? Number(activeYear)
    : new Date().getUTCFullYear()
  const years: string[] = []
  for (let y = center - 5; y <= center + 1; y += 1) {
    years.push(String(y))
  }
  return years
}

function mergeHrefParams(
  base: { activeMonth: string; category?: string; tag?: string },
  overrides?: TransactionsHrefOverrides
) {
  if (!overrides) {
    return {
      activeMonth: base.activeMonth,
      category: base.category,
      tag: base.tag,
      accountId: undefined,
    }
  }
  return {
    activeMonth: base.activeMonth,
    category: overrides.category ?? base.category,
    tag: overrides.tag ?? base.tag,
    accountId: overrides.accountId,
  }
}

export function formatTransactionsHref(
  base: { activeMonth: string; category?: string; tag?: string },
  overrides?: TransactionsHrefOverrides
): string {
  const { activeMonth, category, tag, accountId } = mergeHrefParams(
    base,
    overrides
  )
  const params = new URLSearchParams()
  const range = activeMonth ? yearMonthToDateRange(activeMonth) : null
  if (range) {
    params.set("from", range.from)
    params.set("to", range.to)
  }
  const entries: [string, string | undefined][] = [
    ["category", category],
    ["tag", tag],
    ["accountId", accountId],
  ]
  for (const [key, value] of entries) {
    if (value) params.set(key, value)
  }
  const qs = params.toString()
  return qs ? `/transactions?${qs}` : "/transactions"
}

export function buildAccountTypesById(
  accounts: { id: string; type: string }[] | undefined
): Record<string, string> {
  return Object.fromEntries((accounts ?? []).map((acc) => [acc.id, acc.type]))
}

function findById<T extends { id: string }>(
  items: T[] | undefined,
  id: string
): T | undefined {
  return items?.find((entry) => entry.id === id)
}

function collectFilterLabels(
  category: { name: string } | undefined,
  tag: { name: string } | undefined
): string[] {
  const labels: string[] = []
  if (category) labels.push(category.name)
  if (tag) labels.push(tag.name)
  return labels
}

export function resolveFilterSelection(
  categories: { id: string; name: string }[] | undefined,
  tags: { id: string; name: string }[] | undefined,
  urlState: { category: string; tag: string }
) {
  const category = findById(categories, urlState.category)
  const tag = findById(tags, urlState.tag)
  return {
    categoryId: category?.id,
    categoryName: category?.name,
    tagId: tag?.id,
    hasActiveFilters: Boolean(urlState.category || urlState.tag),
    activeFilterLabels: collectFilterLabels(category, tag),
  }
}

export function resolveSummaryMeta(
  selectedMonth: string | undefined,
  summaryData: { month?: string | null; configured?: boolean } | undefined
) {
  return {
    activeMonth: selectedMonth ?? summaryData?.month ?? "",
    isConfigured: Boolean(summaryData?.configured),
  }
}

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

export function getShortMonthName(
  yearMonth: string | null
): string | undefined {
  if (!yearMonth) return undefined
  const monthNum = Number(yearMonth.slice(5, 7))
  return SHORT_MONTH_NAMES[monthNum - 1]
}

export function formatFilterSuffix(activeFilterLabels?: string[]): string {
  return activeFilterLabels && activeFilterLabels.length > 0
    ? ` · ${activeFilterLabels.join(" · ")}`
    : ""
}
