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

export function DashboardView() {
  const [urlState, setUrlState] = useQueryStates({
    month: parseAsString,
    category: parseAsString.withDefault(""),
    tag: parseAsString.withDefault(""),
  })

  const selectedMonth = urlState.month ?? undefined
  const categoryId = urlState.category
  const tagId = urlState.tag

  const categories = useQuery(categoriesQuery())
  const tags = useQuery(tagsQuery())
  const accounts = useQuery(accountOptionsQuery())

  const category = categories.data?.find((entry) => entry.id === categoryId)
  const tag = tags.data?.find((entry) => entry.id === tagId)

  const summaryQuery = useQuery({
    ...monthlySummaryQuery(selectedMonth, {
      category: category?.name,
      tag: tag?.id,
    }),
    placeholderData: keepPreviousData,
  })

  const activeMonth = selectedMonth ?? summaryQuery.data?.month ?? ""
  const activeParts = parseYearMonth(activeMonth)
  const yearItems = buildYearOptions(activeParts.year).map((yr) => ({
    value: yr,
    label: yr,
  }))
  const isConfigured = Boolean(summaryQuery.data?.configured)
  const hasActiveFilters = Boolean(categoryId || tagId)

  const accountTypesById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const acc of accounts.data ?? []) {
      map[acc.id] = acc.type
    }
    return map
  }, [accounts.data])

  const buildTransactionsHref = useCallback(
    (overrides?: { category?: string; tag?: string; accountId?: string }) => {
      const params = new URLSearchParams()
      const range = activeMonth ? yearMonthToDateRange(activeMonth) : null
      if (range) {
        params.set("from", range.from)
        params.set("to", range.to)
      }
      const nextCategory = overrides?.category ?? category?.name
      if (nextCategory) {
        params.set("category", nextCategory)
      }
      const nextTag = overrides?.tag ?? tag?.id
      if (nextTag) {
        params.set("tag", nextTag)
      }
      if (overrides?.accountId) {
        params.set("accountId", overrides.accountId)
      }
      const qs = params.toString()
      return qs ? `/transactions?${qs}` : "/transactions"
    },
    [activeMonth, category?.name, tag?.id]
  )

  const transactionsHref = buildTransactionsHref()
  const activeFilterLabels = [category?.name, tag?.name].filter(
    (v): v is string => Boolean(v)
  )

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
        <section
          aria-label="Spending filters"
          className="flex flex-wrap items-center gap-2"
        >
                <div className="flex flex-wrap items-center gap-1 rounded-4xl border border-border bg-card p-1">
                  <div
                    role="group"
                    aria-label="Spending period"
                    className="flex items-center gap-0.5"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      disabled={!activeMonth}
                      aria-label="Previous month"
                      className="size-7"
                      onClick={() =>
                        void setUrlState({
                          month: shiftYearMonth(activeMonth, -1),
                        })
                      }
                    >
                      <ChevronLeftIcon className="size-4" />
                    </Button>

                    <Select
                      items={MONTH_OPTIONS}
                      value={activeParts.month || null}
                      onValueChange={(nextMonth) => {
                        if (nextMonth && activeParts.year) {
                          void setUrlState({
                            month: `${activeParts.year}-${nextMonth}`,
                          })
                        }
                      }}
                    >
                      <SelectTrigger
                        className="h-7 w-32 border-transparent bg-transparent px-2 shadow-none"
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
                          void setUrlState({
                            month: `${nextYear}-${activeParts.month}`,
                          })
                        }
                      }}
                    >
                      <SelectTrigger
                        className="h-7 w-20 border-transparent bg-transparent px-2 tabular-nums shadow-none"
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
                      size="icon-xs"
                      disabled={!activeMonth}
                      aria-label="Next month"
                      className="size-7"
                      onClick={() =>
                        void setUrlState({
                          month: shiftYearMonth(activeMonth, 1),
                        })
                      }
                    >
                      <ChevronRightIcon className="size-4" />
                    </Button>
                  </div>

                  <span
                    aria-hidden="true"
                    className="mx-1 h-4 w-px bg-border"
                  />

                  <ReportFilter
                    ariaLabel="Filter by category"
                    allLabel="All categories"
                    entries={categories.data ?? []}
                    value={category?.id}
                    unavailable={!categories.data}
                    onValueChange={(value) =>
                      void setUrlState({ category: value })
                    }
                    triggerClassName="h-7 min-w-32 border-transparent bg-transparent px-2.5 shadow-none"
                  />

                  <span
                    aria-hidden="true"
                    className="mx-1 h-4 w-px bg-border"
                  />

                  <ReportFilter
                    ariaLabel="Filter by tag"
                    allLabel="All tags"
                    entries={tags.data ?? []}
                    value={tag?.id}
                    unavailable={!tags.data}
                    onValueChange={(value) => void setUrlState({ tag: value })}
                    triggerClassName="h-7 min-w-28 border-transparent bg-transparent px-2.5 shadow-none"
                  />
                </div>

                {selectedMonth && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void setUrlState({ month: null })}
                  >
                    This month
                  </Button>
                )}

                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void setUrlState({ category: "", tag: "" })}
                  >
                    Clear filters
                  </Button>
                )}
        </section>
      )}

      {summaryQuery.isPending ? (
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
      ) : summaryQuery.isError ? (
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
      ) : summaryQuery.data.configured ? (
        <div
          aria-busy={summaryQuery.isPlaceholderData}
          className={
            summaryQuery.isPlaceholderData
              ? "space-y-6 opacity-70 transition-opacity"
              : "space-y-6 transition-opacity"
          }
        >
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
      ) : (
        <LocaleSetupAlert>
          Configure your country and currency in Settings to start tracking
          monthly spending.
        </LocaleSetupAlert>
      )}
    </PageLayout>
  )
}
