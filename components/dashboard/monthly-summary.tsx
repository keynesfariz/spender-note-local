"use client"

import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import type { MonthlySpendingSummary } from "@/lib/api/types.generated"
import { formatMinorCurrency, formatYearMonthLabel } from "@/lib/format"

export function MonthlySummary({
  summary,
  transactionsHref,
  activeFilterLabels,
}: {
  summary: MonthlySpendingSummary
  transactionsHref: string
  activeFilterLabels?: string[]
}) {
  const currency = summary.currency ?? "USD"
  const monthLabel = formatYearMonthLabel(summary.month)
  const filterSuffix =
    activeFilterLabels && activeFilterLabels.length > 0
      ? ` · ${activeFilterLabels.join(" · ")}`
      : ""

  return (
    <Card className="ring-foreground/15">
      <CardContent className="grid gap-6 sm:grid-cols-[1fr_auto] sm:items-stretch">
        <div className="monthly-summary-balance min-w-0 space-y-1.5 rounded-xl p-4">
          <p className="text-sm text-foreground">
            Net spending · {monthLabel}
            {filterSuffix}
          </p>
          <p className="monthly-summary-amount font-heading font-semibold tracking-tight text-foreground tabular-nums">
            {formatMinorCurrency(summary.netSpentMinor, currency)}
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

        <dl className="monthly-summary-totals grid grid-cols-3 content-center gap-y-2 border-t pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
          <div>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-credit"
              />
              Expenses
            </dt>
            <dd className="mt-0.5 text-base font-medium tabular-nums">
              {formatMinorCurrency(summary.totalSpentMinor, currency)}
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-wallet"
              />
              Income
            </dt>
            <dd className="mt-0.5 text-base font-medium tabular-nums">
              {formatMinorCurrency(summary.incomeMinor, currency)}
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-primary/70"
              />
              Card payments
            </dt>
            <dd className="mt-0.5 text-base font-medium tabular-nums">
              {formatMinorCurrency(summary.cardPaymentsMinor, currency)}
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
