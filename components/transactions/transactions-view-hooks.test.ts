import assert from "node:assert/strict"
import { test } from "node:test"

import { deriveLedgerMetrics } from "./transactions-view-hooks"

type MockTxQuery = Parameters<typeof deriveLedgerMetrics>[0]

function makeTxQuery(
  overrides: Partial<Pick<MockTxQuery, "data" | "isLoading" | "isError" | "isPlaceholderData">>
): MockTxQuery {
  return {
    data: undefined,
    isLoading: false,
    isError: false,
    isPlaceholderData: false,
    ...overrides,
  } as MockTxQuery
}

test("deriveLedgerMetrics preserves requested page while next page is loading", () => {
  const metrics = deriveLedgerMetrics(
    makeTxQuery({ data: undefined, isLoading: true, isPlaceholderData: false }),
    true,
    2
  )

  assert.equal(metrics.effectivePage, 2)
  assert.equal(metrics.totalCount, 0)
})

test("deriveLedgerMetrics clamps requested page once loaded totalCount is known", () => {
  const emptyMetrics = deriveLedgerMetrics(
    makeTxQuery({
      data: {
        items: [],
        page: 1,
        pageSize: 25,
        totalCount: 0,
        totalGhostCount: 0,
        totalInRangeCount: 0,
        unreviewedInRangeCount: 0,
      },
    }),
    true,
    2
  )

  assert.equal(emptyMetrics.effectivePage, 1)
  assert.equal(emptyMetrics.totalPages, 1)

  const multiPageMetrics = deriveLedgerMetrics(
    makeTxQuery({
      data: {
        items: [],
        page: 2,
        pageSize: 25,
        totalCount: 60,
        totalGhostCount: 0,
        totalInRangeCount: 60,
        unreviewedInRangeCount: 0,
      },
    }),
    true,
    2
  )

  assert.equal(multiPageMetrics.effectivePage, 2)
  assert.equal(multiPageMetrics.totalPages, 3)
})
