import type { ParsedManualImportRow } from "@/lib/manual-import"

export type PreviewCurrencyTotal = {
  currency: string
  expensesMinor: number
  incomeMinor: number
}

export type PreviewSummaryStats = {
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

export function computePreviewSummaryStats(
  selectedValidRows: ParsedManualImportRow[],
  fallbackCurrency: string
): PreviewSummaryStats {
  const byCurrency = new Map<
    string,
    { expensesMinor: number; incomeMinor: number }
  >()
  let minDate = ""
  let maxDate = ""

  for (const row of selectedValidRows) {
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

    if (row.dateDisplay) {
      if (!minDate || row.dateDisplay < minDate) minDate = row.dateDisplay
      if (!maxDate || row.dateDisplay > maxDate) maxDate = row.dateDisplay
    }
  }

  const totals =
    byCurrency.size > 0
      ? Array.from(byCurrency.entries()).map(([curr, values]) => ({
          currency: curr,
          ...values,
        }))
      : [{ currency: fallbackCurrency, expensesMinor: 0, incomeMinor: 0 }]

  return {
    totals,
    dateSpan:
      minDate && maxDate
        ? minDate === maxDate
          ? minDate
          : `${minDate} – ${maxDate}`
        : null,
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
