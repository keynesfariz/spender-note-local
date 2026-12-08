import type { ParsedManualImportRow } from "@/lib/manual-import"

type PreviewCurrencyTotal = {
  currency: string
  expensesMinor: number
  incomeMinor: number
}

type PreviewSummaryStats = {
  totals: PreviewCurrencyTotal[]
  dateSpan: string | null
}

export function getAttentionRows(
  rows: ParsedManualImportRow[]
): ParsedManualImportRow[] {
  return rows.filter(
    (r) =>
      !r.valid ||
      (!r.categoryMatched && Boolean(r.rawCategory)) ||
      r.droppedTags.length > 0
  )
}

function computeCurrencyTotals(
  rows: ParsedManualImportRow[],
  fallbackCurrency: string
): PreviewCurrencyTotal[] {
  const byCurrency = new Map<
    string,
    { expensesMinor: number; incomeMinor: number }
  >()

  for (const row of rows) {
    const rowCurrency = row.currency || fallbackCurrency
    const bucket = byCurrency.get(rowCurrency) ?? {
      expensesMinor: 0,
      incomeMinor: 0,
    }
    if (row.kind === "income") {
      bucket.incomeMinor += row.amountMinor
    } else {
      bucket.expensesMinor += row.amountMinor
    }
    byCurrency.set(rowCurrency, bucket)
  }

  if (byCurrency.size === 0) {
    return [{ currency: fallbackCurrency, expensesMinor: 0, incomeMinor: 0 }]
  }

  return Array.from(byCurrency.entries(), ([currency, values]) => ({
    currency,
    ...values,
  }))
}

function computeDateSpan(rows: ParsedManualImportRow[]): string | null {
  const dates = rows
    .map((row) => row.dateDisplay)
    .filter(Boolean)
    .sort()

  if (dates.length === 0) return null
  const first = dates[0]
  const last = dates[dates.length - 1]
  return first === last ? first : `${first} – ${last}`
}

export function computePreviewSummaryStats(
  selectedValidRows: ParsedManualImportRow[],
  fallbackCurrency: string
): PreviewSummaryStats {
  return {
    totals: computeCurrencyTotals(selectedValidRows, fallbackCurrency),
    dateSpan: computeDateSpan(selectedValidRows),
  }
}

export function getMismatchedCurrencies(
  selectedValidRows: ParsedManualImportRow[],
  accountCurrency?: string
): string[] {
  if (!accountCurrency) return []
  const mismatched = new Set<string>()
  for (const row of selectedValidRows) {
    if (row.currency && row.currency !== accountCurrency) {
      mismatched.add(row.currency)
    }
  }
  return Array.from(mismatched)
}
