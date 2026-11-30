"use client"

import { useState } from "react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type {
  MonthlySpendingSummary,
  SpendingGroupRow,
} from "@/lib/api/types.generated"
import { formatMinorCurrency, formatSignedMinor } from "@/lib/format"

type BreakdownMode = "combined" | "expenses" | "incomes"

function filterAndSortRows(
  rows: SpendingGroupRow[],
  mode: BreakdownMode
): SpendingGroupRow[] {
  const filtered = rows.filter((row) => {
    if (mode === "expenses") return row.expense_count > 0
    if (mode === "incomes") return row.income_count > 0
    return row.expense_count + row.income_count > 0
  })

  return [...filtered].sort((a, b) => {
    const aVal =
      mode === "expenses"
        ? a.expense_minor
        : mode === "incomes"
          ? a.income_minor
          : a.net_minor
    const bVal =
      mode === "expenses"
        ? b.expense_minor
        : mode === "incomes"
          ? b.income_minor
          : b.net_minor
    if (aVal !== bVal) return bVal - aVal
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
  const visibleRows = filterAndSortRows(rows, mode)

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
              const count =
                mode === "expenses"
                  ? row.expense_count
                  : mode === "incomes"
                    ? row.income_count
                    : row.expense_count + row.income_count

              const primaryAmount =
                mode === "expenses"
                  ? formatMinorCurrency(row.expense_minor, currency)
                  : mode === "incomes"
                    ? formatMinorCurrency(row.income_minor, currency)
                    : row.net_minor < 0
                      ? formatSignedMinor(row.net_minor, currency)
                      : formatMinorCurrency(row.net_minor, currency)

              const isNetInflow = mode === "combined" && row.net_minor < 0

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
                      {primaryAmount}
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

export function BreakdownPanels({
  summary,
}: {
  summary: MonthlySpendingSummary
}) {
  const [mode, setMode] = useState<BreakdownMode>("combined")
  const currency = summary.currency ?? "USD"

  const prefix =
    mode === "expenses"
      ? "Expenses"
      : mode === "incomes"
        ? "Incomes"
        : "Net"
  const emptyNoun =
    mode === "expenses"
      ? "spending"
      : mode === "incomes"
        ? "income"
        : "activity"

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
            <TabsTrigger value="combined">Combined</TabsTrigger>
            <TabsTrigger value="expenses">Expenses</TabsTrigger>
            <TabsTrigger value="incomes">Incomes</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <BreakdownCard
          title={`${prefix} by category`}
          emptyText={`No local-currency ${emptyNoun} by category yet.`}
          rows={summary.byCategory}
          mode={mode}
          currency={currency}
        />
        <BreakdownCard
          title={`${prefix} by tag`}
          emptyText={`No local-currency ${emptyNoun} by tag yet.`}
          rows={summary.byTag}
          mode={mode}
          currency={currency}
        />
        <BreakdownCard
          title={`${prefix} by account`}
          emptyText={`No local-currency ${emptyNoun} by account yet.`}
          rows={summary.byAccount}
          mode={mode}
          currency={currency}
        />
      </div>
    </section>
  )
}
