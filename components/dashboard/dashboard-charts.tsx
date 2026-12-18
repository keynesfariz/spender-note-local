"use client"

import { memo, useMemo, type ComponentProps, type ReactElement } from "react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from "recharts"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { useNumberFormat } from "@/hooks/use-number-format"
import type {
  DailySpendingPoint,
  MonthlySpendingSummary,
} from "@/lib/api/types.generated"
import {
  formatMinorCompact,
  formatMinorCurrency,
  formatYearMonthLabel,
} from "@/lib/format"
import { type NumberFormatConfig } from "@/lib/number-format"
import { formatDayTick, getShortMonthName } from "./dashboard-view-helpers"

const cashflowChartConfig = {
  expense_minor: {
    label: "Expenses",
    color: "var(--peach)",
  },
  income_minor: {
    label: "Income",
    color: "var(--mint)",
  },
  net_minor: {
    label: "Net spending",
    color: "var(--primary)",
  },
} satisfies ChartConfig

const CHART_MARGIN = { top: 8, right: 8, left: 0, bottom: 0 } as const
const LINE_DOT = { r: 3 } as const

function formatMonthTick(month: string): string {
  return getShortMonthName(month) ?? month
}

function createTooltipFormatter(
  config: ChartConfig,
  currency: string,
  numberFormat: NumberFormatConfig
) {
  return function formatTooltipValue(value: unknown, name: unknown) {
    const key = String(name)
    const label = config[key]?.label ?? key
    return (
      <div className="flex flex-1 items-center justify-between gap-4">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono font-medium tabular-nums">
          {formatMinorCurrency(Number(value), currency, numberFormat)}
        </span>
      </div>
    )
  }
}

function extractDailyTooltipNetMinor(
  payload: ComponentProps<typeof ChartTooltipContent>["payload"]
): number | null {
  const firstPoint = payload?.[0]?.payload as DailySpendingPoint | undefined
  return typeof firstPoint?.net_minor === "number" ? firstPoint.net_minor : null
}

function DailyTooltipContent({
  payload,
  formatter,
  ...props
}: Omit<ComponentProps<typeof ChartTooltipContent>, "formatter"> & {
  formatter: ReturnType<typeof createTooltipFormatter>
}) {
  if (!props.active || !payload?.length) {
    return null
  }

  const netMinor = extractDailyTooltipNetMinor(payload)
  const footer = netMinor !== null ? formatter(netMinor, "net_minor") : null

  return (
    <ChartTooltipContent
      {...props}
      payload={payload}
      formatter={formatter}
      footer={footer}
    />
  )
}

function CashflowChartCard({
  title,
  description,
  emptyText,
  hasActivity,
  config,
  children,
}: {
  title: string
  description: string
  emptyText: string
  hasActivity: boolean
  config: ChartConfig
  children: ReactElement
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {!hasActivity ? (
          <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
            {emptyText}
          </div>
        ) : (
          <ChartContainer config={config} className="h-60 w-full">
            {children}
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}

export const DashboardCharts = memo(function DashboardCharts({
  summary,
}: {
  summary: MonthlySpendingSummary
}) {
  const numberFormat = useNumberFormat()
  const currency = summary.currency ?? "USD"
  const dailySeries = summary.dailySeries ?? []
  const monthlyTrend = summary.monthlyTrend ?? []
  const tooltipFormatter = useMemo(
    () => createTooltipFormatter(cashflowChartConfig, currency, numberFormat),
    [currency, numberFormat]
  )

  const hasDailyActivity = dailySeries.some(
    (point) => point.expense_minor !== 0 || point.income_minor !== 0
  )
  const hasTrendActivity = monthlyTrend.some(
    (point) => point.expense_minor !== 0 || point.income_minor !== 0
  )

  return (
    <section aria-label="Cashflow charts" className="grid gap-4 lg:grid-cols-2">
      <CashflowChartCard
        title="This month"
        description={`Daily expenses and income for ${formatYearMonthLabel(summary.month)}`}
        emptyText="No local-currency expenses or income recorded for this month."
        hasActivity={hasDailyActivity}
        config={cashflowChartConfig}
      >
        <BarChart accessibilityLayer data={dailySeries} margin={CHART_MARGIN}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={16}
            tickFormatter={formatDayTick}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={48}
            tickFormatter={(v) =>
              formatMinorCompact(Number(v), currency, numberFormat)
            }
          />
          <ChartTooltip
            content={<DailyTooltipContent formatter={tooltipFormatter} />}
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar
            dataKey="expense_minor"
            fill="var(--color-expense_minor)"
            radius={[3, 3, 0, 0]}
          />
          <Bar
            dataKey="income_minor"
            fill="var(--color-income_minor)"
            radius={[3, 3, 0, 0]}
          />
        </BarChart>
      </CashflowChartCard>

      <CashflowChartCard
        title="6-month trend"
        description={`Expenses, income, and net spending through ${formatYearMonthLabel(summary.month)}`}
        emptyText="No local-currency activity across the last 6 months."
        hasActivity={hasTrendActivity}
        config={cashflowChartConfig}
      >
        <ComposedChart
          accessibilityLayer
          data={monthlyTrend}
          margin={CHART_MARGIN}
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tickFormatter={formatMonthTick}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={48}
            tickFormatter={(v) =>
              formatMinorCompact(Number(v), currency, numberFormat)
            }
          />
          <ChartTooltip
            content={<ChartTooltipContent formatter={tooltipFormatter} />}
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar
            dataKey="expense_minor"
            fill="var(--color-expense_minor)"
            radius={[3, 3, 0, 0]}
          />
          <Bar
            dataKey="income_minor"
            fill="var(--color-income_minor)"
            radius={[3, 3, 0, 0]}
          />
          <Line
            type="monotone"
            dataKey="net_minor"
            stroke="var(--color-net_minor)"
            strokeWidth={2}
            dot={LINE_DOT}
          />
        </ComposedChart>
      </CashflowChartCard>
    </section>
  )
})
