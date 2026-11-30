"use client"

import { memo, useMemo, useState } from "react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type {
  MonthlySpendingSummary,
  SpendingGroupRow,
} from "@/lib/api/types.generated"
import { formatMinorCurrency } from "@/lib/format"

type BreakdownMode = "combined" | "expenses" | "incomes"

const MODE_CONFIG: Record<
  BreakdownMode,
  {
    label: string
    titlePrefix: string
    emptyNoun: string
    getCount: (row: SpendingGroupRow) => number
    getAmount: (row: SpendingGroupRow) => number
  }
> = {
  combined: {
    label: "Combined",
    titlePrefix: "Net",
    emptyNoun: "activity",
    getCount: (row) => row.expense_count + row.income_count,
    getAmount: (row) => row.net_minor,
  },
  expenses: {
    label: "Expenses",
    titlePrefix: "Expenses",
    emptyNoun: "spending",
    getCount: (row) => row.expense_count,
    getAmount: (row) => row.expense_minor,
  },
  incomes: {
    label: "Incomes",
    titlePrefix: "Incomes",
    emptyNoun: "income",
    getCount: (row) => row.income_count,
    getAmount: (row) => row.income_minor,
  },
}

const MODES: BreakdownMode[] = ["combined", "expenses", "incomes"]

function filterAndSortRows(
  rows: SpendingGroupRow[],
  mode: BreakdownMode
): SpendingGroupRow[] {
  const { getCount, getAmount } = MODE_CONFIG[mode]
  const filtered = rows.filter((row) => getCount(row) > 0)

  return filtered.sort((a, b) => {
    const diff = getAmount(b) - getAmount(a)
    if (diff !== 0) return diff
    const labelCmp = a.label.localeCompare(b.label)
    if (labelCmp !== 0) return labelCmp
    return a.key.localeCompare(b.key)
  })
}

function BreakdownCard({
  title,
  emptyText,
  rows,
  mode,
  currency,
}: {
  title: string
  emptyText: string
  rows: SpendingGroupRow[]
  mode: BreakdownMode
  currency: string
}) {
  const visibleRows = useMemo(
    () => filterAndSortRows(rows, mode),
    [rows, mode]
  )
  const { getCount, getAmount } = MODE_CONFIG[mode]

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {visibleRows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          <ul className="space-y-2">
            {visibleRows.map((row, idx) => {
              const count = getCount(row)
              const amount = getAmount(row)
              const isNetInflow = mode === "combined" && amount < 0

              return (
                <li key={row.key}>
                  {idx > 0 && <Separator className="mb-2" />}
                  <div className="flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{row.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {count} {count === 1 ? "tx" : "txs"}
                        {mode === "combined" && (
                          <>
                            {" · "}Exp{" "}
                            {formatMinorCurrency(row.expense_minor, currency)}
                            {" · "}Inc{" "}
                            {formatMinorCurrency(row.income_minor, currency)}
                          </>
                        )}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-medium tabular-nums ${
                        isNetInflow
                          ? "text-emerald-600 dark:text-emerald-400"
                          : ""
                      }`}
                    >
                      {formatMinorCurrency(amount, currency)}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

export const BreakdownPanels = memo(function BreakdownPanels({
  summary,
}: {
  summary: MonthlySpendingSummary
}) {
  const [mode, setMode] = useState<BreakdownMode>("combined")
  const currency = summary.currency ?? "USD"
  const { titlePrefix, emptyNoun } = MODE_CONFIG[mode]

  return (
    <section aria-label="Cashflow breakdowns" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">
          Breakdowns
        </h2>
        <Tabs
          value={mode}
          onValueChange={(value) => setMode(value as BreakdownMode)}
        >
          <TabsList>
            {MODES.map((m) => (
              <TabsTrigger key={m} value={m}>
                {MODE_CONFIG[m].label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <BreakdownCard
          title={`${titlePrefix} by category`}
          emptyText={`No local-currency ${emptyNoun} by category yet.`}
          rows={summary.byCategory}
          mode={mode}
          currency={currency}
        />
        <BreakdownCard
          title={`${titlePrefix} by tag`}
          emptyText={`No local-currency ${emptyNoun} by tag yet.`}
          rows={summary.byTag}
          mode={mode}
          currency={currency}
        />
        <BreakdownCard
          title={`${titlePrefix} by account`}
          emptyText={`No local-currency ${emptyNoun} by account yet.`}
          rows={summary.byAccount}
          mode={mode}
          currency={currency}
        />
      </div>
    </section>
  )
})
