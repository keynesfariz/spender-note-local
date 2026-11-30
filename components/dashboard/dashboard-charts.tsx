"use client"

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
import type { MonthlySpendingSummary } from "@/lib/api/types.generated"
import { formatMinorCurrency, formatSignedMinor } from "@/lib/format"

const dailyChartConfig = {
  expense_minor: {
    label: "Expenses",
    color: "var(--chart-1)",
  },
  income_minor: {
    label: "Income",
    color: "var(--chart-3)",
  },
} satisfies ChartConfig

const trendChartConfig = {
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

export function DashboardCharts({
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
      <Card>
        <CardHeader>
          <CardTitle>This month</CardTitle>
          <CardDescription>
            Daily expenses and income for {summary.month}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!hasDailyActivity ? (
            <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
              No local-currency expenses or income recorded for this month.
            </div>
          ) : (
            <ChartContainer
              config={dailyChartConfig}
              className="h-60 w-full"
            >
              <BarChart
                accessibilityLayer
                data={dailySeries}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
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
                  content={
                    <ChartTooltipContent
                      formatter={(value, name) => {
                        const label =
                          name === "income_minor" ? "Income" : "Expenses"
                        return (
                          <div className="flex flex-1 items-center justify-between gap-4">
                            <span className="text-muted-foreground">
                              {label}
                            </span>
                            <span className="font-mono font-medium tabular-nums">
                              {formatMinorCurrency(Number(value), currency)}
                            </span>
                          </div>
                        )
                      }}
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
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>6-month trend</CardTitle>
          <CardDescription>
            Expenses, income, and net spending through {summary.month}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!hasTrendActivity ? (
            <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
              No local-currency activity across the last 6 months.
            </div>
          ) : (
            <ChartContainer
              config={trendChartConfig}
              className="h-60 w-full"
            >
              <ComposedChart
                accessibilityLayer
                data={monthlyTrend}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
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
                      formatter={(value, name) => {
                        const num = Number(value)
                        const label =
                          name === "income_minor"
                            ? "Income"
                            : name === "net_minor"
                              ? "Net spending"
                              : "Expenses"
                        const formatted =
                          name === "net_minor" && num < 0
                            ? formatSignedMinor(num, currency)
                            : formatMinorCurrency(num, currency)
                        return (
                          <div className="flex flex-1 items-center justify-between gap-4">
                            <span className="text-muted-foreground">
                              {label}
                            </span>
                            <span className="font-mono font-medium tabular-nums">
                              {formatted}
                            </span>
                          </div>
                        )
                      }}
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
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
