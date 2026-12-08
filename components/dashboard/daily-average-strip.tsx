"use client"

import { Card, CardContent } from "@/components/ui/card"
import type { MonthlySpendingSummary } from "@/lib/api/types.generated"
import { formatMinorCurrency } from "@/lib/format"
import {
  formatFilterSuffix,
  getShortMonthName,
} from "./dashboard-view-helpers"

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
  currency: string
): string {
  if (amountMinor === null) {
    return "—"
  }
  return formatMinorCurrency(amountMinor, currency)
}

export function DailyAverageStrip({
  summary,
  activeFilterLabels,
}: {
  summary: MonthlySpendingSummary
  activeFilterLabels?: string[]
}) {
  const currency = summary.currency ?? "USD"
  const filterSuffix = formatFilterSuffix(activeFilterLabels)

  return (
    <Card className="ring-foreground/15">
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium text-foreground">
            Daily average{filterSuffix}
          </p>
          <p className="text-xs text-muted-foreground">
            {formatSettledRangeLabel(summary.month, summary.settledDays)}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-6 border-t pt-3 sm:border-t-0 sm:pt-0">
          <div>
            <dt className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-credit"
              />
              Expenses / day
            </dt>
            <dd className="mt-0.5 text-base font-medium tabular-nums">
              {formatDailyAverageValue(summary.dailyAvgExpenseMinor, currency)}
            </dd>
          </div>
          <div>
            <dt className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-primary/70"
              />
              Net spending / day
            </dt>
            <dd className="mt-0.5 text-base font-medium tabular-nums">
              {formatDailyAverageValue(summary.dailyAvgNetMinor, currency)}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  )
}
