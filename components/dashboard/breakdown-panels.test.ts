import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import { localeQuery } from "@/lib/api/settings"
import type { MonthlySpendingSummary } from "@/lib/api/types.generated"
import {
  BreakdownPanels,
  getTagBreakdownHref,
  type BuildTransactionsHref,
} from "./breakdown-panels"

const buildHref: BuildTransactionsHref = (overrides) => {
  const params = new URLSearchParams({ from: "2026-11-01", to: "2026-11-30" })
  if (overrides?.tag) params.set("tag", overrides.tag)
  return `/transactions?${params.toString()}`
}

test("getTagBreakdownHref passes untagged sentinel for synthetic untagged row", () => {
  assert.equal(
    getTagBreakdownHref({ key: "untagged" }, buildHref),
    "/transactions?from=2026-11-01&to=2026-11-30&tag=__untagged__"
  )
})

test("getTagBreakdownHref passes tag UUID for real tag rows", () => {
  assert.equal(
    getTagBreakdownHref({ key: "tag-uuid-123" }, buildHref),
    "/transactions?from=2026-11-01&to=2026-11-30&tag=tag-uuid-123"
  )
})

const sampleSummary: MonthlySpendingSummary = {
  configured: true,
  timezone: "UTC",
  month: "2026-11",
  startUtc: "2026-11-01T00:00:00Z",
  endUtc: "2026-11-30T23:59:59Z",
  currency: "USD",
  netSpentMinor: 123456,
  totalSpentMinor: 200050,
  incomeMinor: 76594,
  cardPaymentsMinor: 0,
  foreignCardPaymentCount: 0,
  transactionCount: 2,
  foreignCurrencyCount: 0,
  settledDays: 10,
  dailyAvgExpenseMinor: 20005,
  dailyAvgNetMinor: 12346,
  byCategory: [
    {
      key: "Food",
      label: "Food",
      total_minor: 200050,
      count: 2,
      expense_minor: 200050,
      income_minor: 76594,
      net_minor: 123456,
      expense_count: 1,
      income_count: 1,
    },
  ],
  byTag: [],
  byAccount: [],
  dailySeries: [],
  monthlyTrend: [],
}

test("BreakdownPanels formats row and split amounts with configured non-default separators", () => {
  const queryClient = new QueryClient()
  queryClient.setQueryData(localeQuery().queryKey, {
    timezone: "UTC",
    currency: "USD",
    thousand_separator: ".",
    decimal_separator: ",",
  })

  const html = renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(BreakdownPanels, {
        summary: sampleSummary,
        buildTransactionsHref: buildHref,
        flowMode: "net",
        onFlowModeChange: () => {},
      })
    )
  )

  assert.ok(html.includes("$1.234,56"))
  assert.ok(html.includes("$2.000,50"))
  assert.ok(html.includes("$765,94"))
})

test("BreakdownPanels falls back to default separators while locale query is empty", () => {
  const queryClient = new QueryClient()
  const html = renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(BreakdownPanels, {
        summary: sampleSummary,
        buildTransactionsHref: buildHref,
        flowMode: "net",
        onFlowModeChange: () => {},
      })
    )
  )

  assert.ok(html.includes("$1,234.56"))
  assert.ok(html.includes("$2,000.50"))
  assert.ok(html.includes("$765.94"))
})
