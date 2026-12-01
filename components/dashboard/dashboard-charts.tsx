"use client"

import { memo, type ComponentProps, type ReactElement } from "react"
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
import type {
  DailySpendingPoint,
  MonthlySpendingSummary,
} from "@/lib/api/types.generated"
import { formatMinorCurrency } from "@/lib/format"

const cashflowChartConfig = {
  expense_minor: {
    label: "Expenses",
    color: "var(--chart-1)",
  },
  income_minor: {
    label: "Income",
    color: "var(--chart-3)",
  },
  net_minor: {
    label: "Net spending",
    color: "var(--chart-5)",
  },
} satisfies ChartConfig

const CHART_MARGIN = { top: 8, right: 8, left: 0, bottom: 0 } as const
const LINE_DOT = { r: 3 } as const

const shortMonthNames = [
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
]

function formatDayTick(date: string): string {
  const day = Number(date.slice(8, 10))
  return Number.isNaN(day) ? date : String(day)
}

function formatMonthTick(month: string): string {
  const monthNum = Number(month.slice(5, 7))
  if (monthNum >= 1 && monthNum <= 12) {
    return shortMonthNames[monthNum - 1]
  }
  return month
}

function formatAxisCompact(value: number, currency: string): string {
  if (value === 0) return "0"
  const abs = Math.abs(value)
  const sign = value < 0 ? "-" : ""
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1)}B`
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1)}M`
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(0)}k`
  }
  return formatMinorCurrency(value, currency)
}

function createTooltipFormatter(config: ChartConfig, currency: string) {
  return function formatTooltipValue(value: unknown, name: unknown) {
    const key = String(name)
    const label = config[key]?.label ?? key
    return (
      <div className="flex flex-1 items-center justify-between gap-4">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono font-medium tabular-nums">
          {formatMinorCurrency(Number(value), currency)}
        </span>
      </div>
    )
  }
}

function DailyTooltipContent({
  payload,
  currency,
  ...props
}: ComponentProps<typeof ChartTooltipContent> & {
  currency: string
}) {
  const firstPoint = payload?.[0]?.payload as DailySpendingPoint | undefined
  const enrichedPayload =
    payload && firstPoint && typeof firstPoint.net_minor === "number"
      ? [
          ...payload,
          {
            dataKey: "net_minor",
            name: "net_minor",
            value: firstPoint.net_minor,
            color: "var(--color-net_minor)",
            graphicalItemId: "net_minor",
            payload: firstPoint,
          },
        ]
      : payload

  return (
    <ChartTooltipContent
      {...props}
      payload={enrichedPayload}
      formatter={createTooltipFormatter(cashflowChartConfig, currency)}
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
  const currency = summary.currency ?? "USD"
  const dailySeries = summary.dailySeries ?? []
  const monthlyTrend = summary.monthlyTrend ?? []

  const hasDailyActivity = dailySeries.some(
    (point) => point.expense_minor !== 0 || point.income_minor !== 0
  )
  const hasTrendActivity = monthlyTrend.some(
    (point) => point.expense_minor !== 0 || point.income_minor !== 0
  )

  return (
    <section
      aria-label="Cashflow charts"
      className="grid gap-4 lg:grid-cols-2"
    >
      <CashflowChartCard
        title="This month"
        description={`Daily expenses and income for ${summary.month}`}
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
            tickFormatter={(v) => formatAxisCompact(Number(v), currency)}
          />
          <ChartTooltip
            content={<DailyTooltipContent currency={currency} />}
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
        description={`Expenses, income, and net spending through ${summary.month}`}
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
            tickFormatter={(v) => formatAxisCompact(Number(v), currency)}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                formatter={createTooltipFormatter(
                  cashflowChartConfig,
                  currency
                )}
              />
            }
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
