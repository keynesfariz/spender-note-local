"use client"

import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { useNumberFormat } from "@/hooks/use-number-format"
import type { MonthlySpendingSummary } from "@/lib/api/types.generated"
import { formatMinorCurrency, formatYearMonthLabel } from "@/lib/format"
import { formatFilterSuffix } from "./dashboard-view-helpers"

export function MonthlySummary({
  summary,
  transactionsHref,
  activeFilterLabels,
}: {
  summary: MonthlySpendingSummary
  transactionsHref: string
  activeFilterLabels?: string[]
}) {
  const numberFormat = useNumberFormat()
  const currency = summary.currency ?? "USD"
  const monthLabel = formatYearMonthLabel(summary.month)
  const filterSuffix = formatFilterSuffix(activeFilterLabels)

  return (
    <Card className="monthly-summary ring-foreground/15">
      <CardContent className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="min-w-0 space-y-2">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Net spending · {monthLabel}
            {filterSuffix}
          </p>
          <p className="monthly-summary-amount font-heading font-semibold tracking-tight text-foreground tabular-nums">
            {formatMinorCurrency(summary.netSpentMinor, currency, numberFormat)}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-sm">
            <Link
              href={transactionsHref}
              className="text-link underline-offset-4 hover:underline"
            >
              {summary.transactionCount}{" "}
              {summary.transactionCount === 1 ? "transaction" : "transactions"}
            </Link>
            {summary.foreignCurrencyCount > 0 && (
              <Badge
                variant="secondary"
                render={<Link href={transactionsHref} />}
              >
                {summary.foreignCurrencyCount} foreign (uncounted)
              </Badge>
            )}
          </div>
        </div>

        <dl className="monthly-summary-totals grid grid-cols-3 border-t pt-4 lg:rounded-xl lg:border lg:bg-card lg:p-4">
          <div>
            <dt className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-credit"
              />
              Expenses
            </dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">
              {formatMinorCurrency(
                summary.totalSpentMinor,
                currency,
                numberFormat
              )}
            </dd>
          </div>
          <div>
            <dt className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-wallet"
              />
              Income
            </dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">
              {formatMinorCurrency(summary.incomeMinor, currency, numberFormat)}
            </dd>
          </div>
          <div>
            <dt className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-primary/70"
              />
              Card payments
            </dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">
              {formatMinorCurrency(
                summary.cardPaymentsMinor,
                currency,
                numberFormat
              )}
            </dd>
            {summary.foreignCardPaymentCount > 0 && (
              <Badge
                variant="secondary"
                className="mt-1"
                render={<Link href={transactionsHref} />}
              >
                +{summary.foreignCardPaymentCount} foreign
              </Badge>
            )}
          </div>
        </dl>
      </CardContent>
    </Card>
  )
}
