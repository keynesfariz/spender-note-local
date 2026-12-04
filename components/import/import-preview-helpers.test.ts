import assert from "node:assert/strict"
import { test } from "node:test"

import type { ParsedManualImportRow } from "@/lib/manual-import"
import {
  computePreviewSummaryStats,
  getAttentionRows,
  getMismatchedCurrencies,
} from "./import-preview-helpers"

function makeRow(
  overrides: Partial<ParsedManualImportRow> = {}
): ParsedManualImportRow {
  return {
    index: 0,
    valid: true,
    kind: "expense",
    amountDisplay: "10.00",
    amountMinor: 1000,
    currency: "USD",
    dateDisplay: "2026-11-15",
    occurredAtUtc: "2026-11-15T10:00:00.000Z",
    remark: "Coffee",
    rawCategory: "Food",
    resolvedCategory: "Food",
    categoryMatched: true,
    matchedTags: [],
    droppedTags: [],
    note: "",
    ...overrides,
  }
}

test("computePreviewSummaryStats returns zeroed fallback currency when empty", () => {
  assert.deepEqual(computePreviewSummaryStats([], "IDR"), {
    totals: [{ currency: "IDR", expensesMinor: 0, incomeMinor: 0 }],
    dateSpan: null,
  })
})

test("computePreviewSummaryStats aggregates expenses and income per currency and computes date span", () => {
  const rows = [
    makeRow({
      index: 0,
      kind: "expense",
      amountMinor: 1500,
      currency: "USD",
      dateDisplay: "2026-11-18",
    }),
    makeRow({
      index: 1,
      kind: "income",
      amountMinor: 5000,
      currency: "USD",
      dateDisplay: "2026-11-12",
    }),
    makeRow({
      index: 2,
      kind: "expense",
      amountMinor: 20000,
      currency: "IDR",
      dateDisplay: "2026-11-15",
    }),
  ]

  assert.deepEqual(computePreviewSummaryStats(rows, "USD"), {
    totals: [
      { currency: "USD", expensesMinor: 1500, incomeMinor: 5000 },
      { currency: "IDR", expensesMinor: 20000, incomeMinor: 0 },
    ],
    dateSpan: "2026-11-12 – 2026-11-18",
  })
})

test("computePreviewSummaryStats returns single date when all rows share one date", () => {
  const rows = [makeRow({ dateDisplay: "2026-11-15" })]
  assert.equal(computePreviewSummaryStats(rows, "USD").dateSpan, "2026-11-15")
})

test("getMismatchedCurrencies returns unique currencies differing from account currency", () => {
  const matching = [makeRow({ currency: "USD" })]
  assert.deepEqual(getMismatchedCurrencies(matching, undefined), [])
  assert.deepEqual(getMismatchedCurrencies(matching, "USD"), [])

  const mixed = [
    makeRow({ index: 0, currency: "EUR" }),
    makeRow({ index: 1, currency: "USD" }),
    makeRow({ index: 2, currency: "EUR" }),
    makeRow({ index: 3, currency: "JPY" }),
  ]
  assert.deepEqual(getMismatchedCurrencies(mixed, "USD"), ["EUR", "JPY"])
})

test("getAttentionRows selects invalid rows, unmatched non-empty categories, and dropped tags", () => {
  const cleanRow = makeRow({ index: 0 })
  const emptyCategoryRow = makeRow({
    index: 1,
    rawCategory: "",
    categoryMatched: false,
  })
  const invalidRow = makeRow({ index: 2, valid: false })
  const unmatchedCategoryRow = makeRow({
    index: 3,
    rawCategory: "UnknownCat",
    categoryMatched: false,
  })
  const droppedTagRow = makeRow({ index: 4, droppedTags: ["old-tag"] })

  assert.deepEqual(
    getAttentionRows([
      cleanRow,
      emptyCategoryRow,
      invalidRow,
      unmatchedCategoryRow,
      droppedTagRow,
    ]).map((r) => r.index),
    [2, 3, 4]
  )
})
