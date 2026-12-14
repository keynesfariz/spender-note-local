import assert from "node:assert/strict"
import { test } from "node:test"

import { getBulkEditButtonState } from "./transaction-list-bulk-bar"
import {
  createDialogSession,
  createDialogSessionTracker,
  deriveLedgerMetrics,
} from "./transactions-view-hooks"

type MockTxQuery = Parameters<typeof deriveLedgerMetrics>[0]

function makeTxQuery(
  overrides: Partial<
    Pick<MockTxQuery, "data" | "isLoading" | "isError" | "isPlaceholderData">
  >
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

test("createDialogSession snapshots selection and bumps key on every open", () => {
  const selection = [{ id: "tx-1" }, { id: "tx-2" }]
  const first = createDialogSession(null, selection)
  selection.push({ id: "tx-3" })
  selection.splice(0, 1)

  assert.equal(first.key, 1)
  assert.deepEqual(
    first.transactions.map((tx) => tx.id),
    ["tx-1", "tx-2"]
  )

  const reopened = createDialogSession(first, [{ id: "tx-1" }, { id: "tx-2" }])
  assert.equal(reopened.key, 2)
  assert.deepEqual(
    reopened.transactions.map((tx) => tx.id),
    ["tx-1", "tx-2"]
  )
})

test("createDialogSessionTracker keeps keys monotonic across close and reopen", () => {
  const tracker = createDialogSessionTracker<{ id: string }>()
  const selection = [{ id: "tx-1" }, { id: "tx-2" }]

  const first = tracker.next(selection)
  // Closing the dialog drops the session but must not reset the key:
  // a reopened dialog remounts by key, and reusing key 1 would keep
  // stale draft state mounted.
  const reopened = tracker.next(selection)
  const third = tracker.next([{ id: "tx-9" }])

  assert.deepEqual([first.key, reopened.key, third.key], [1, 2, 3])
  assert.deepEqual(
    reopened.transactions.map((tx) => tx.id),
    ["tx-1", "tx-2"]
  )
})

test("createDialogSessionTracker snapshots merge sessions with mode", () => {
  const tracker = createDialogSessionTracker<{ id: string }>()
  const selection = [{ id: "tx-1" }]

  const merge = tracker.nextMerge("combine", selection)
  selection.push({ id: "tx-2" })

  assert.equal(merge.key, 1)
  assert.equal(merge.mode, "combine")
  assert.deepEqual(
    merge.transactions.map((tx) => tx.id),
    ["tx-1"]
  )
  assert.equal(tracker.nextMerge("duplicate", []).key, 2)
})

test("getBulkEditButtonState disables Edit for transfers or busy mutations", () => {
  assert.deepEqual(getBulkEditButtonState([{ kind: "expense" }], false), {
    disabled: false,
    showTransferTooltip: false,
  })
  assert.deepEqual(
    getBulkEditButtonState([{ kind: "expense" }, { kind: "transfer" }], false),
    { disabled: true, showTransferTooltip: true }
  )
  assert.deepEqual(getBulkEditButtonState([{ kind: "income" }], true), {
    disabled: true,
    showTransferTooltip: false,
  })
})
