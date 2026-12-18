"use client"

import Link from "next/link"
import { memo, useMemo } from "react"

import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { useNumberFormat } from "@/hooks/use-number-format"
import type {
  MonthlySpendingSummary,
  SpendingGroupRow,
} from "@/lib/api/types.generated"
import { formatMinorCurrency } from "@/lib/format"
import { type NumberFormatConfig } from "@/lib/number-format"
import { UNTAGGED_TAG_FILTER } from "@/lib/transaction-list"
import { type DashboardFlowMode } from "./dashboard-view-helpers"
import { FlowModeTabs } from "./flow-mode-tabs"

const MODE_CONFIG: Record<
  DashboardFlowMode,
  {
    titlePrefix: string
    emptyNoun: string
    getCount: (row: SpendingGroupRow) => number
    getAmount: (row: SpendingGroupRow) => number
  }
> = {
  net: {
    titlePrefix: "Net",
    emptyNoun: "activity",
    getCount: (row) => row.expense_count + row.income_count,
    getAmount: (row) => row.net_minor,
  },
  expenses: {
    titlePrefix: "Expenses",
    emptyNoun: "spending",
    getCount: (row) => row.expense_count,
    getAmount: (row) => row.expense_minor,
  },
  incomes: {
    titlePrefix: "Incomes",
    emptyNoun: "income",
    getCount: (row) => row.income_count,
    getAmount: (row) => row.income_minor,
  },
}

function filterAndSortRows(
  rows: SpendingGroupRow[],
  mode: DashboardFlowMode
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

function AccountTypeBadge({ accountType }: { accountType?: string }) {
  if (!accountType) return null
  if (accountType === "credit_card") {
    return <Badge className="bg-credit text-credit-foreground">Credit</Badge>
  }
  return <Badge className="bg-wallet text-wallet-foreground">Wallet</Badge>
}

function BreakdownRowAmount({
  amount,
  currency,
  numberFormat,
  isNetInflow,
}: {
  amount: number
  currency: string
  numberFormat: NumberFormatConfig
  isNetInflow: boolean
}) {
  return (
    <div className="shrink-0 text-right">
      <span
        className={`font-medium tabular-nums ${isNetInflow ? "text-primary" : ""}`}
      >
        {formatMinorCurrency(amount, currency, numberFormat)}
      </span>
      {isNetInflow && (
        <span className="block text-xs text-muted-foreground">Net inflow</span>
      )}
    </div>
  )
}

function BreakdownRow({
  row,
  showSeparator,
  mode,
  currency,
  numberFormat,
  href,
  accountType,
}: {
  row: SpendingGroupRow
  showSeparator: boolean
  mode: DashboardFlowMode
  currency: string
  numberFormat: NumberFormatConfig
  href: string | null
  accountType?: string
}) {
  const { getCount, getAmount } = MODE_CONFIG[mode]
  const count = getCount(row)
  const amount = getAmount(row)
  const isNetInflow = mode === "net" && amount < 0
  const showSplit =
    mode === "net" && row.expense_minor > 0 && row.income_minor > 0

  const rowContent = (
    <div className="flex items-start justify-between gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted/60">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="truncate font-medium">{row.label}</p>
          <AccountTypeBadge accountType={accountType} />
        </div>
        <p className="text-xs text-muted-foreground">
          {count} {count === 1 ? "transaction" : "transactions"}
          {showSplit && (
            <>
              {" · "}Expenses{" "}
              {formatMinorCurrency(row.expense_minor, currency, numberFormat)}
              {" · "}Income{" "}
              {formatMinorCurrency(row.income_minor, currency, numberFormat)}
            </>
          )}
        </p>
      </div>
      <BreakdownRowAmount
        amount={amount}
        currency={currency}
        numberFormat={numberFormat}
        isNetInflow={isNetInflow}
      />
    </div>
  )

  return (
    <li>
      {showSeparator && <Separator className="my-1" />}
      {href ? (
        <Link
          href={href}
          className="block rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {rowContent}
        </Link>
      ) : (
        rowContent
      )}
    </li>
  )
}

function BreakdownColumn({
  title,
  emptyText,
  rows,
  mode,
  currency,
  numberFormat,
  getRowHref,
  accountTypesById,
  className,
}: {
  title: string
  emptyText: string
  rows: SpendingGroupRow[]
  mode: DashboardFlowMode
  currency: string
  numberFormat: NumberFormatConfig
  getRowHref: (row: SpendingGroupRow) => string | null
  accountTypesById?: Record<string, string>
  className?: string
}) {
  const visibleRows = useMemo(() => filterAndSortRows(rows, mode), [rows, mode])

  return (
    <div className={className}>
      <h3 className="mb-3 font-heading text-sm font-medium text-muted-foreground">
        {title}
      </h3>
      {visibleRows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="space-y-1">
          {visibleRows.map((row, idx) => (
            <BreakdownRow
              key={row.key}
              row={row}
              showSeparator={idx > 0}
              mode={mode}
              currency={currency}
              numberFormat={numberFormat}
              href={getRowHref(row)}
              accountType={accountTypesById?.[row.key]}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

export type BuildTransactionsHref = (overrides?: {
  category?: string
  tag?: string
  accountId?: string
}) => string

export function getTagBreakdownHref(
  row: Pick<SpendingGroupRow, "key">,
  buildTransactionsHref: BuildTransactionsHref
): string {
  if (!row.key) return buildTransactionsHref()
  return buildTransactionsHref({
    tag: row.key === "untagged" ? UNTAGGED_TAG_FILTER : row.key,
  })
}

export const BreakdownPanels = memo(function BreakdownPanels({
  summary,
  buildTransactionsHref,
  accountTypesById,
  flowMode,
  onFlowModeChange,
}: {
  summary: MonthlySpendingSummary
  buildTransactionsHref: BuildTransactionsHref
  accountTypesById?: Record<string, string>
  flowMode: DashboardFlowMode
  onFlowModeChange: (mode: DashboardFlowMode) => void
}) {
  const numberFormat = useNumberFormat()
  const mode = flowMode
  const currency = summary.currency ?? "USD"
  const { titlePrefix, emptyNoun } = MODE_CONFIG[mode]

  const categoryHref = (row: SpendingGroupRow) =>
    row.key && row.key !== "__uncategorized__"
      ? buildTransactionsHref({ category: row.label })
      : buildTransactionsHref()
  const tagHref = (row: SpendingGroupRow) =>
    getTagBreakdownHref(row, buildTransactionsHref)
  const accountHref = (row: SpendingGroupRow) =>
    row.key && row.key !== "__unassigned__"
      ? buildTransactionsHref({ accountId: row.key })
      : buildTransactionsHref()

  return (
    <section aria-label="Cashflow breakdowns">
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
          <h2 className="font-heading text-base font-medium">Breakdowns</h2>
          <FlowModeTabs value={mode} onValueChange={onFlowModeChange} />
        </div>
        <div className="grid divide-y divide-border md:grid-cols-3 md:divide-x md:divide-y-0">
          <BreakdownColumn
            title={`${titlePrefix} by category`}
            emptyText={`No local-currency ${emptyNoun} by category yet.`}
            rows={summary.byCategory}
            mode={mode}
            currency={currency}
            numberFormat={numberFormat}
            getRowHref={categoryHref}
            className="p-6"
          />
          <BreakdownColumn
            title={`${titlePrefix} by tag`}
            emptyText={`No local-currency ${emptyNoun} by tag yet.`}
            rows={summary.byTag}
            mode={mode}
            currency={currency}
            numberFormat={numberFormat}
            getRowHref={tagHref}
            className="p-6"
          />
          <BreakdownColumn
            title={`${titlePrefix} by account`}
            emptyText={`No local-currency ${emptyNoun} by account yet.`}
            rows={summary.byAccount}
            mode={mode}
            currency={currency}
            numberFormat={numberFormat}
            accountTypesById={accountTypesById}
            getRowHref={accountHref}
            className="p-6"
          />
        </div>
      </Card>
    </section>
  )
})
