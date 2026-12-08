"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import Link from "next/link"
import { parseAsString, useQueryStates } from "nuqs"
import { useCallback, useMemo } from "react"

import { BreakdownPanels } from "@/components/dashboard/breakdown-panels"
import { DashboardCharts } from "@/components/dashboard/dashboard-charts"
import { MonthlySummary } from "@/components/dashboard/monthly-summary"
import { LocaleSetupAlert } from "@/components/locale/locale-setup-alert"
import { PageLayout } from "@/components/PageLayout"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { accountOptionsQuery } from "@/lib/api/accounts"
import { categoriesQuery } from "@/lib/api/categories"
import { tagsQuery } from "@/lib/api/tags"
import { monthlySummaryQuery } from "@/lib/api/transactions"
import { shiftYearMonth, yearMonthToDateRange } from "@/lib/format"

const MONTH_OPTIONS = [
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

function parseYearMonth(yearMonth: string): { year: string; month: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim())
  if (!match) return { year: "", month: "" }
  return { year: match[1], month: match[2] }
}

function buildYearOptions(activeYear: string): string[] {
  const center = /^\d{4}$/.test(activeYear)
    ? Number(activeYear)
    : new Date().getUTCFullYear()
  const years: string[] = []
  for (let y = center - 5; y <= center + 1; y += 1) {
    years.push(String(y))
  }
  return years
}

function ReportFilter({
  ariaLabel,
  allLabel,
  entries,
  value,
  onValueChange,
  unavailable,
  triggerClassName,
}: {
  ariaLabel: string
  allLabel: string
  entries: { id: string; name: string }[]
  value: string | undefined
  onValueChange: (value: string) => void
  unavailable: boolean
  triggerClassName?: string
}) {
  const items = [
    { value: "", label: allLabel },
    ...entries.map((entry) => ({ value: entry.id, label: entry.name })),
  ]
  return (
    <Select
      items={items}
      value={value ?? ""}
      disabled={unavailable}
      onValueChange={(nextValue) => onValueChange(nextValue ?? "")}
    >
      <SelectTrigger aria-label={ariaLabel} className={triggerClassName}>
        <SelectValue />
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

function formatTransactionsHref({
  activeMonth,
  category,
  tag,
  accountId,
}: {
  activeMonth: string
  category?: string
  tag?: string
  accountId?: string
}): string {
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

function SpendingFiltersBar({
  activeMonth,
  selectedMonth,
  categories,
  tags,
  categoryId,
  tagId,
  hasActiveFilters,
  onUpdateUrl,
}: {
  activeMonth: string
  selectedMonth: string | undefined
  categories: { id: string; name: string }[] | undefined
  tags: { id: string; name: string }[] | undefined
  categoryId: string | undefined
  tagId: string | undefined
  hasActiveFilters: boolean
  onUpdateUrl: (patch: {
    month?: string | null
    category?: string
    tag?: string
  }) => void
}) {
  const activeParts = parseYearMonth(activeMonth)
  const yearItems = buildYearOptions(activeParts.year).map((yr) => ({
    value: yr,
    label: yr,
  }))

  return (
    <section
      aria-label="Spending filters"
      className="flex flex-wrap items-center gap-2"
    >
      <div className="flex flex-wrap items-center gap-1 rounded-4xl border border-border bg-card p-1">
        <div
          role="group"
          aria-label="Spending period"
          className="flex max-w-full items-center gap-0.5"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={!activeMonth}
            aria-label="Previous month"
            onClick={() =>
              onUpdateUrl({ month: shiftYearMonth(activeMonth, -1) })
            }
          >
            <ChevronLeftIcon className="size-4" />
          </Button>

          <Select
            items={MONTH_OPTIONS}
            value={activeParts.month || null}
            onValueChange={(nextMonth) => {
              if (nextMonth && activeParts.year) {
                onUpdateUrl({ month: `${activeParts.year}-${nextMonth}` })
              }
            }}
          >
            <SelectTrigger
              className="w-32 min-w-0 border-transparent bg-transparent px-2 shadow-none"
              aria-label="Select month"
            >
              <SelectValue placeholder="Month" />
            </SelectTrigger>
            <SelectContent>
              {MONTH_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            items={yearItems}
            value={activeParts.year || null}
            onValueChange={(nextYear) => {
              if (nextYear && activeParts.month) {
                onUpdateUrl({ month: `${nextYear}-${activeParts.month}` })
              }
            }}
          >
            <SelectTrigger
              className="w-20 min-w-0 border-transparent bg-transparent px-2 tabular-nums shadow-none"
              aria-label="Select year"
            >
              <SelectValue placeholder="Year" />
            </SelectTrigger>
            <SelectContent>
              {yearItems.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={!activeMonth}
            aria-label="Next month"
            onClick={() =>
              onUpdateUrl({ month: shiftYearMonth(activeMonth, 1) })
            }
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>

        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

        <ReportFilter
          ariaLabel="Filter by category"
          allLabel="All categories"
          entries={categories ?? []}
          value={categoryId}
          unavailable={!categories}
          onValueChange={(value) => onUpdateUrl({ category: value })}
          triggerClassName="min-w-32 border-transparent bg-transparent px-2.5 shadow-none"
        />

        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

        <ReportFilter
          ariaLabel="Filter by tag"
          allLabel="All tags"
          entries={tags ?? []}
          value={tagId}
          unavailable={!tags}
          onValueChange={(value) => onUpdateUrl({ tag: value })}
          triggerClassName="min-w-28 border-transparent bg-transparent px-2.5 shadow-none"
        />
      </div>

      {selectedMonth && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => onUpdateUrl({ month: null })}
        >
          This month
        </Button>
      )}

      {hasActiveFilters && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => onUpdateUrl({ category: "", tag: "" })}
        >
          Clear filters
        </Button>
      )}
    </section>
  )
}

function DashboardLoadingSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-32 w-full" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    </div>
  )
}

function DashboardBody({
  summaryQuery,
  transactionsHref,
  activeFilterLabels,
  buildTransactionsHref,
  accountTypesById,
}: {
  summaryQuery: ReturnType<typeof useQuery<Awaited<ReturnType<NonNullable<ReturnType<typeof monthlySummaryQuery>["queryFn"]>>>>>
  transactionsHref: string
  activeFilterLabels: string[]
  buildTransactionsHref: (overrides?: {
    category?: string
    tag?: string
    accountId?: string
  }) => string
  accountTypesById: Record<string, string>
}) {
  if (summaryQuery.isPending) {
    return <DashboardLoadingSkeleton />
  }

  if (summaryQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Couldn’t load spending</AlertTitle>
        <AlertDescription>
          <p>{summaryQuery.error.message}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void summaryQuery.refetch()}
          >
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  if (!summaryQuery.data.configured) {
    return (
      <LocaleSetupAlert>
        Configure your country and currency in Settings to start tracking
        monthly spending.
      </LocaleSetupAlert>
    )
  }

  const busyClass = summaryQuery.isPlaceholderData
    ? "space-y-6 opacity-70 transition-opacity"
    : "space-y-6 transition-opacity"

  return (
    <div aria-busy={summaryQuery.isPlaceholderData} className={busyClass}>
      <MonthlySummary
        summary={summaryQuery.data}
        transactionsHref={transactionsHref}
        activeFilterLabels={activeFilterLabels}
      />
      <DashboardCharts summary={summaryQuery.data} />
      <BreakdownPanels
        summary={summaryQuery.data}
        buildTransactionsHref={buildTransactionsHref}
        accountTypesById={accountTypesById}
      />
    </div>
  )
}

function buildAccountTypesById(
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

function useDashboardData(urlState: {
  month: string | null
  category: string
  tag: string
}) {
  const selectedMonth = urlState.month ?? undefined
  const categories = useQuery(categoriesQuery())
  const tags = useQuery(tagsQuery())
  const accounts = useQuery(accountOptionsQuery())

  const category = findById(categories.data, urlState.category)
  const tag = findById(tags.data, urlState.tag)

  const summaryQuery = useQuery({
    ...monthlySummaryQuery(selectedMonth, {
      category: category?.name,
      tag: tag?.id,
    }),
    placeholderData: keepPreviousData,
  })

  const accountTypesById = useMemo(
    () => buildAccountTypesById(accounts.data),
    [accounts.data]
  )

  const summaryData = summaryQuery.data

  return {
    selectedMonth,
    categories: categories.data,
    tags: tags.data,
    category,
    tag,
    summaryQuery,
    activeMonth: selectedMonth ?? summaryData?.month ?? "",
    isConfigured: Boolean(summaryData?.configured),
    accountTypesById,
    activeFilterLabels: collectFilterLabels(category, tag),
  }
}

export function DashboardView() {
  const [urlState, setUrlState] = useQueryStates({
    month: parseAsString,
    category: parseAsString.withDefault(""),
    tag: parseAsString.withDefault(""),
  })

  const {
    selectedMonth,
    categories,
    tags,
    category,
    tag,
    summaryQuery,
    activeMonth,
    isConfigured,
    accountTypesById,
    activeFilterLabels,
  } = useDashboardData(urlState)

  const buildTransactionsHref = useCallback(
    (overrides?: { category?: string; tag?: string; accountId?: string }) =>
      formatTransactionsHref({
        activeMonth,
        category: overrides?.category ?? category?.name,
        tag: overrides?.tag ?? tag?.id,
        accountId: overrides?.accountId,
      }),
    [activeMonth, category?.name, tag?.id]
  )

  const transactionsHref = buildTransactionsHref()

  return (
    <PageLayout
      title="Monthly Spending"
      subtitle="Track spending across synced emails and manual entries."
      actions={
        isConfigured ? (
          <Link
            href={transactionsHref}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            View transactions
          </Link>
        ) : undefined
      }
    >
      {isConfigured && (
        <SpendingFiltersBar
          activeMonth={activeMonth}
          selectedMonth={selectedMonth}
          categories={categories}
          tags={tags}
          categoryId={category?.id}
          tagId={tag?.id}
          hasActiveFilters={Boolean(urlState.category || urlState.tag)}
          onUpdateUrl={(patch) => void setUrlState(patch)}
        />
      )}

      <DashboardBody
        summaryQuery={summaryQuery}
        transactionsHref={transactionsHref}
        activeFilterLabels={activeFilterLabels}
        buildTransactionsHref={buildTransactionsHref}
        accountTypesById={accountTypesById}
      />
    </PageLayout>
  )
}
