"use client"

import { memo, useCallback, useMemo } from "react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"

import { Card, CardContent } from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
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
  formatSignedMinor,
} from "@/lib/format"
import {
  DEFAULT_NUMBER_FORMAT,
  type NumberFormatConfig,
} from "@/lib/number-format"
import {
  DASHBOARD_FLOW_MODES,
  DEFAULT_DASHBOARD_FLOW_MODE,
  formatDayTick,
  formatFilterSuffix,
  getShortMonthName,
  type DashboardFlowMode,
} from "./dashboard-view-helpers"

interface DailyAveragePoint {
  date: string
  expense_minor: number
  income_minor: number
  net_minor: number
  cumAvgExpenseMinor: number | null
  cumAvgIncomeMinor: number | null
  cumAvgNetMinor: number | null
  deltaExpenseMinor: number | null
  deltaIncomeMinor: number | null
  deltaNetMinor: number | null
}

function roundHalfAwayFromZero(value: number): number {
  return (value < 0 ? -Math.round(-value) : Math.round(value)) || 0
}

export function buildDailyAverageSeries(
  dailySeries: DailySpendingPoint[],
  settledDays: number
): DailyAveragePoint[] {
  const clampedSettled = Math.max(0, Math.min(settledDays, dailySeries.length))
  let cumExpense = 0
  let cumIncome = 0
  let cumNet = 0
  let prevAvgExpense: number | null = null
  let prevAvgIncome: number | null = null
  let prevAvgNet: number | null = null

  return dailySeries.map((point, index) => {
    if (index >= clampedSettled) {
      return {
        date: point.date,
        expense_minor: point.expense_minor,
        income_minor: point.income_minor,
        net_minor: point.net_minor,
        cumAvgExpenseMinor: null,
        cumAvgIncomeMinor: null,
        cumAvgNetMinor: null,
        deltaExpenseMinor: null,
        deltaIncomeMinor: null,
        deltaNetMinor: null,
      }
    }

    const dayNumber = index + 1
    cumExpense += point.expense_minor
    cumIncome += point.income_minor
    cumNet += point.net_minor

    const avgExpense = roundHalfAwayFromZero(cumExpense / dayNumber)
    const avgIncome = roundHalfAwayFromZero(cumIncome / dayNumber)
    const avgNet = roundHalfAwayFromZero(cumNet / dayNumber)

    const deltaExpense =
      prevAvgExpense === null ? null : avgExpense - prevAvgExpense
    const deltaIncome =
      prevAvgIncome === null ? null : avgIncome - prevAvgIncome
    const deltaNet = prevAvgNet === null ? null : avgNet - prevAvgNet

    prevAvgExpense = avgExpense
    prevAvgIncome = avgIncome
    prevAvgNet = avgNet

    return {
      date: point.date,
      expense_minor: point.expense_minor,
      income_minor: point.income_minor,
      net_minor: point.net_minor,
      cumAvgExpenseMinor: avgExpense,
      cumAvgIncomeMinor: avgIncome,
      cumAvgNetMinor: avgNet,
      deltaExpenseMinor: deltaExpense,
      deltaIncomeMinor: deltaIncome,
      deltaNetMinor: deltaNet,
    }
  })
}

export function getLatestDailyAvgIncomeMinor(
  series: DailyAveragePoint[],
  settledDays: number
): number | null {
  if (settledDays <= 0 || series.length === 0) {
    return null
  }
  const lastIndex = Math.min(settledDays, series.length) - 1
  return series[lastIndex]?.cumAvgIncomeMinor ?? null
}

export function formatDailyAverageDelta(
  deltaMinor: number | null,
  currency: string,
  numberFormat: NumberFormatConfig = DEFAULT_NUMBER_FORMAT
): string | null {
  if (deltaMinor === null) {
    return null
  }
  return `${formatSignedMinor(deltaMinor, currency, numberFormat)}/day`
}

export function formatSettledRangeLabel(
  month: string | null,
  settledDays: number
): string {
  if (settledDays <= 0) {
    return "No settled days yet"
  }

  const shortMonth = getShortMonthName(month)
  const dayCountLabel = `${settledDays} settled ${settledDays === 1 ? "day" : "days"}`
  if (!shortMonth) {
    return dayCountLabel
  }

  const rangeLabel =
    settledDays === 1 ? `${shortMonth} 1` : `${shortMonth} 1–${settledDays}`
  return `${rangeLabel} · ${dayCountLabel}`
}

export function formatDailyAverageValue(
  amountMinor: number | null,
  currency: string,
  numberFormat: NumberFormatConfig = DEFAULT_NUMBER_FORMAT
): string {
  if (amountMinor === null) {
    return "—"
  }
  return formatMinorCurrency(amountMinor, currency, numberFormat)
}

const FLOW_SERIES_CONFIG: Record<
  DashboardFlowMode,
  {
    avgKey: "cumAvgExpenseMinor" | "cumAvgIncomeMinor" | "cumAvgNetMinor"
    deltaKey: "deltaExpenseMinor" | "deltaIncomeMinor" | "deltaNetMinor"
    dayKey: "expense_minor" | "income_minor" | "net_minor"
    avgLabel: string
    dayLabel: string
    color: string
    dotClass: string
  }
> = {
  expenses: {
    avgKey: "cumAvgExpenseMinor",
    deltaKey: "deltaExpenseMinor",
    dayKey: "expense_minor",
    avgLabel: "Expenses / day",
    dayLabel: "Day's expenses",
    color: "var(--peach)",
    dotClass: "bg-credit",
  },
  incomes: {
    avgKey: "cumAvgIncomeMinor",
    deltaKey: "deltaIncomeMinor",
    dayKey: "income_minor",
    avgLabel: "Incomes / day",
    dayLabel: "Day's income",
    color: "var(--mint)",
    dotClass: "bg-wallet",
  },
  net: {
    avgKey: "cumAvgNetMinor",
    deltaKey: "deltaNetMinor",
    dayKey: "net_minor",
    avgLabel: "Net spending / day",
    dayLabel: "Day's net",
    color: "var(--primary)",
    dotClass: "bg-primary/70",
  },
}

const KPI_ORDER: readonly DashboardFlowMode[] = DASHBOARD_FLOW_MODES.map(
  (mode) => mode.value
)
const CHART_MARGIN = { top: 8, right: 8, left: 0, bottom: 0 } as const
const SINGLE_DAY_DOT = { r: 3 } as const
const ACTIVE_DOT = { r: 4 } as const

const CHART_CONFIG: ChartConfig = {
  cumAvgExpenseMinor: {
    label: FLOW_SERIES_CONFIG.expenses.avgLabel,
    color: FLOW_SERIES_CONFIG.expenses.color,
  },
  cumAvgIncomeMinor: {
    label: FLOW_SERIES_CONFIG.incomes.avgLabel,
    color: FLOW_SERIES_CONFIG.incomes.color,
  },
  cumAvgNetMinor: {
    label: FLOW_SERIES_CONFIG.net.avgLabel,
    color: FLOW_SERIES_CONFIG.net.color,
  },
}

interface DailyAverageLineSpec {
  mode: DashboardFlowMode
  avgKey: "cumAvgExpenseMinor" | "cumAvgIncomeMinor" | "cumAvgNetMinor"
  color: string
  isActive: boolean
  strokeWidth: number
  strokeOpacity: number
}

export function getDailyAverageLineSpecs(
  activeFlowMode: DashboardFlowMode
): DailyAverageLineSpec[] {
  const orderedModes: DashboardFlowMode[] = [
    ...KPI_ORDER.filter((mode) => mode !== activeFlowMode),
    activeFlowMode,
  ]

  return orderedModes.map((mode) => {
    const cfg = FLOW_SERIES_CONFIG[mode]
    const isActive = mode === activeFlowMode
    return {
      mode,
      avgKey: cfg.avgKey,
      color: cfg.color,
      isActive,
      strokeWidth: isActive ? 2.5 : 2,
      strokeOpacity: isActive ? 1 : 0.5,
    }
  })
}

interface DailyAverageTooltipRow {
  mode: DashboardFlowMode
  label: string
  formattedValue: string
  dotClass: string
  isActive: boolean
}

interface DailyAverageTooltipModel {
  date: string
  rows: DailyAverageTooltipRow[]
  deltaText: string | null
  dayLabel: string
  formattedDayAmount: string
}

export function buildDailyAverageTooltipModel(
  point: DailyAveragePoint,
  flowMode: DashboardFlowMode,
  currency: string,
  numberFormat: NumberFormatConfig = DEFAULT_NUMBER_FORMAT
): DailyAverageTooltipModel | null {
  if (
    point.cumAvgExpenseMinor === null ||
    point.cumAvgIncomeMinor === null ||
    point.cumAvgNetMinor === null
  ) {
    return null
  }

  const activeCfg = FLOW_SERIES_CONFIG[flowMode]
  const rows: DailyAverageTooltipRow[] = KPI_ORDER.map((mode) => {
    const cfg = FLOW_SERIES_CONFIG[mode]
    return {
      mode,
      label: cfg.avgLabel,
      formattedValue: formatMinorCurrency(
        point[cfg.avgKey] as number,
        currency,
        numberFormat
      ),
      dotClass: cfg.dotClass,
      isActive: mode === flowMode,
    }
  })

  return {
    date: point.date,
    rows,
    deltaText: formatDailyAverageDelta(
      point[activeCfg.deltaKey],
      currency,
      numberFormat
    ),
    dayLabel: activeCfg.dayLabel,
    formattedDayAmount: formatMinorCurrency(
      point[activeCfg.dayKey],
      currency,
      numberFormat
    ),
  }
}

function DailyAverageTooltip({
  active,
  payload,
  flowMode,
  currency,
  numberFormat,
}: {
  active?: boolean
  payload?: Array<{ payload?: DailyAveragePoint }>
  flowMode: DashboardFlowMode
  currency: string
  numberFormat: NumberFormatConfig
}) {
  if (!active || !payload?.length) {
    return null
  }
  const point = payload[0]?.payload
  if (!point) {
    return null
  }

  const model = buildDailyAverageTooltipModel(
    point,
    flowMode,
    currency,
    numberFormat
  )
  if (!model) {
    return null
  }

  return (
    <div className="grid min-w-48 gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium text-foreground">{model.date}</div>
      <div className="grid gap-1">
        {model.rows.map((row) => {
          const tone = row.isActive
            ? "font-medium text-foreground"
            : "text-muted-foreground"
          return (
            <div
              key={row.mode}
              className="flex items-center justify-between gap-4"
            >
              <span className={`flex items-center gap-1.5 ${tone}`}>
                <span
                  aria-hidden="true"
                  className={`size-2 shrink-0 rounded-full ${row.dotClass}`}
                />
                <span>{row.label}</span>
              </span>
              <span className={`font-mono tabular-nums ${tone}`}>
                {row.formattedValue}
              </span>
            </div>
          )
        })}
        {model.deltaText !== null && (
          <div className="flex items-center justify-between gap-4 border-t border-border/50 pt-1">
            <span className="text-muted-foreground">vs prev day</span>
            <span className="font-mono text-muted-foreground tabular-nums">
              {model.deltaText}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 border-t border-border/50 pt-1">
          <span className="text-muted-foreground">{model.dayLabel}</span>
          <span className="font-mono tabular-nums">
            {model.formattedDayAmount}
          </span>
        </div>
      </div>
    </div>
  )
}

export const DailyAverageStrip = memo(function DailyAverageStrip({
  summary,
  flowMode = DEFAULT_DASHBOARD_FLOW_MODE,
  activeFilterLabels,
}: {
  summary: MonthlySpendingSummary
  flowMode?: DashboardFlowMode
  activeFilterLabels?: string[]
}) {
  const numberFormat = useNumberFormat()
  const currency = summary.currency ?? "USD"
  const filterSuffix = formatFilterSuffix(activeFilterLabels)

  const series = useMemo(
    () =>
      summary.settledDays <= 0
        ? []
        : buildDailyAverageSeries(summary.dailySeries, summary.settledDays),
    [summary.dailySeries, summary.settledDays]
  )

  const dailyAvgIncomeMinor = useMemo(
    () => getLatestDailyAvgIncomeMinor(series, summary.settledDays),
    [series, summary.settledDays]
  )

  const lineSpecs = useMemo(
    () => getDailyAverageLineSpecs(flowMode),
    [flowMode]
  )

  const formatYAxisTick = useCallback(
    (value: number) =>
      formatMinorCompact(Number(value), currency, numberFormat),
    [currency, numberFormat]
  )

  const kpiValues: Record<DashboardFlowMode, number | null> = {
    expenses: summary.dailyAvgExpenseMinor,
    incomes: dailyAvgIncomeMinor,
    net: summary.dailyAvgNetMinor,
  }

  return (
    <Card className="ring-foreground/15">
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium text-foreground">
              Daily average{filterSuffix}
            </p>
            <p className="text-xs text-muted-foreground">
              {formatSettledRangeLabel(summary.month, summary.settledDays)}
            </p>
          </div>

          <dl className="grid grid-cols-3 gap-4 border-t pt-3 sm:gap-6 sm:border-t-0 sm:pt-0">
            {KPI_ORDER.map((mode) => {
              const cfg = FLOW_SERIES_CONFIG[mode]
              const isActive = mode === flowMode
              return (
                <div
                  key={mode}
                  className={isActive ? "opacity-100" : "opacity-65"}
                >
                  <dt className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
                    <span
                      aria-hidden="true"
                      className={`size-2 shrink-0 rounded-full ${cfg.dotClass}`}
                    />
                    <span
                      className={isActive ? "font-medium text-foreground" : ""}
                    >
                      {cfg.avgLabel}
                    </span>
                  </dt>
                  <dd className="mt-0.5 text-base font-medium tabular-nums">
                    {formatDailyAverageValue(
                      kpiValues[mode],
                      currency,
                      numberFormat
                    )}
                  </dd>
                </div>
              )
            })}
          </dl>
        </div>

        {summary.settledDays >= 1 && series.length > 0 && (
          <ChartContainer config={CHART_CONFIG} className="h-44 w-full">
            <LineChart data={series} margin={CHART_MARGIN}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={formatDayTick}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={16}
              />
              <YAxis
                tickFormatter={formatYAxisTick}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <ChartTooltip
                content={
                  <DailyAverageTooltip
                    flowMode={flowMode}
                    currency={currency}
                    numberFormat={numberFormat}
                  />
                }
              />
              {lineSpecs.map((spec) => (
                <Line
                  key={spec.mode}
                  type="monotone"
                  dataKey={spec.avgKey}
                  stroke={spec.color}
                  strokeWidth={spec.strokeWidth}
                  strokeOpacity={spec.strokeOpacity}
                  connectNulls={false}
                  dot={summary.settledDays === 1 ? SINGLE_DAY_DOT : false}
                  activeDot={spec.isActive ? ACTIVE_DOT : false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
})
