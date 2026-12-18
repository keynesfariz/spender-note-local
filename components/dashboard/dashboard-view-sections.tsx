"use client"

import { type useQuery } from "@tanstack/react-query"
import { ChevronLeftIcon, ChevronRightIcon, InfoIcon } from "lucide-react"
import { memo, useMemo } from "react"

import { BreakdownPanels } from "@/components/dashboard/breakdown-panels"
import { DailyAverageStrip } from "@/components/dashboard/daily-average-strip"
import { DashboardCharts } from "@/components/dashboard/dashboard-charts"
import { MonthlySummary } from "@/components/dashboard/monthly-summary"
import { LocaleSetupAlert } from "@/components/locale/locale-setup-alert"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { type monthlySummaryQuery } from "@/lib/api/transactions"
import { shiftYearMonth } from "@/lib/format"
import {
  buildYearOptions,
  MONTH_OPTIONS,
  parseYearMonth,
  type DashboardFlowMode,
  type TransactionsHrefOverrides,
} from "./dashboard-view-helpers"
import { FlowModeTabs } from "./flow-mode-tabs"

const ReportFilter = memo(function ReportFilter({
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
  const items = useMemo(
    () => [
      { value: "", label: allLabel },
      ...entries.map((entry) => ({ value: entry.id, label: entry.name })),
    ],
    [allLabel, entries]
  )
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
})

const PeriodSelector = memo(function PeriodSelector({
  activeMonth,
  onSelectMonth,
}: {
  activeMonth: string
  onSelectMonth: (month: string) => void
}) {
  const activeParts = parseYearMonth(activeMonth)
  const yearItems = useMemo(
    () =>
      buildYearOptions(activeParts.year).map((yr) => ({
        value: yr,
        label: yr,
      })),
    [activeParts.year]
  )

  return (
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
        onClick={() => onSelectMonth(shiftYearMonth(activeMonth, -1))}
      >
        <ChevronLeftIcon className="size-4" />
      </Button>

      <Select
        items={MONTH_OPTIONS}
        value={activeParts.month || null}
        onValueChange={(nextMonth) => {
          if (nextMonth && activeParts.year) {
            onSelectMonth(`${activeParts.year}-${nextMonth}`)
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
            onSelectMonth(`${nextYear}-${activeParts.month}`)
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
        onClick={() => onSelectMonth(shiftYearMonth(activeMonth, 1))}
      >
        <ChevronRightIcon className="size-4" />
      </Button>
    </div>
  )
})

export function SpendingFiltersBar({
  flowMode,
  onFlowModeChange,
  activeMonth,
  selectedMonth,
  categories,
  tags,
  categoryId,
  tagId,
  hasActiveFilters,
  onUpdateUrl,
}: {
  flowMode: DashboardFlowMode
  onFlowModeChange: (mode: DashboardFlowMode) => void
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
  return (
    <section
      aria-label="Spending filters"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-1.5">
        <FlowModeTabs value={flowMode} onValueChange={onFlowModeChange} />

        <Tooltip>
          <TooltipTrigger
            aria-label="Flow toggle scope"
            className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <InfoIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent side="bottom">
            Applies to Daily average and Breakdowns. Cashflow charts below are
            not affected.
          </TooltipContent>
        </Tooltip>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="flex flex-wrap items-center gap-1 rounded-4xl border border-border bg-card p-1">
          <PeriodSelector
            activeMonth={activeMonth}
            onSelectMonth={(month) => onUpdateUrl({ month })}
          />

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
      </div>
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

type MonthlySummaryQueryResult = ReturnType<
  typeof useQuery<
    Awaited<
      ReturnType<NonNullable<ReturnType<typeof monthlySummaryQuery>["queryFn"]>>
    >
  >
>

export function DashboardBody({
  summaryQuery,
  flowMode,
  onFlowModeChange,
  transactionsHref,
  activeFilterLabels,
  buildTransactionsHref,
  accountTypesById,
}: {
  summaryQuery: MonthlySummaryQueryResult
  flowMode: DashboardFlowMode
  onFlowModeChange: (mode: DashboardFlowMode) => void
  transactionsHref: string
  activeFilterLabels: string[]
  buildTransactionsHref: (overrides?: TransactionsHrefOverrides) => string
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
      <DailyAverageStrip
        summary={summaryQuery.data}
        flowMode={flowMode}
        activeFilterLabels={activeFilterLabels}
      />
      <DashboardCharts summary={summaryQuery.data} />
      <BreakdownPanels
        summary={summaryQuery.data}
        flowMode={flowMode}
        onFlowModeChange={onFlowModeChange}
        buildTransactionsHref={buildTransactionsHref}
        accountTypesById={accountTypesById}
      />
    </div>
  )
}
