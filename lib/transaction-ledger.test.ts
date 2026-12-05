import assert from "node:assert/strict"
import { test } from "node:test"

import {
  clampPage,
  deriveEffectivePage,
  getTotalPages,
  selectAllIds,
  selectSelectedTransactions,
  selectVisibleSelectedIds,
  toggleSelectedId,
} from "./transaction-ledger"

test("getTotalPages computes at least 1 page for empty and non-empty counts", () => {
  assert.equal(getTotalPages(0, 25), 1)
  assert.equal(getTotalPages(-5, 25), 1)
  assert.equal(getTotalPages(1, 25), 1)
  assert.equal(getTotalPages(25, 25), 1)
  assert.equal(getTotalPages(26, 25), 2)
  assert.equal(getTotalPages(50, 0), 1)
})

test("clampPage bounds page numbers between 1 and totalPages", () => {
  assert.equal(clampPage(0, 3), 1)
  assert.equal(clampPage(-2, 3), 1)
  assert.equal(clampPage(2, 3), 2)
  assert.equal(clampPage(5, 3), 3)
  assert.equal(clampPage(Number.NaN, 3), 1)
  assert.equal(clampPage(2.9, 3), 2)
})

test("deriveEffectivePage preserves requested page before totalCount loads and clamps once loaded", () => {
  assert.deepEqual(
    deriveEffectivePage({
      requestedPage: 3,
      totalCount: undefined,
      pageSize: 25,
    }),
    { page: 3, totalPages: 1, wasClamped: false }
  )

  assert.deepEqual(
    deriveEffectivePage({
      requestedPage: 0,
      totalCount: undefined,
      pageSize: 25,
    }),
    { page: 1, totalPages: 1, wasClamped: false }
  )

  assert.deepEqual(
    deriveEffectivePage({ requestedPage: 3, totalCount: 30, pageSize: 25 }),
    { page: 2, totalPages: 2, wasClamped: true }
  )

  assert.deepEqual(
    deriveEffectivePage({ requestedPage: 2, totalCount: 50, pageSize: 25 }),
    { page: 2, totalPages: 2, wasClamped: false }
  )

  assert.deepEqual(
    deriveEffectivePage({ requestedPage: 2, totalCount: 0, pageSize: 25 }),
    { page: 1, totalPages: 1, wasClamped: true }
  )
})

test("selectVisibleSelectedIds and selectSelectedTransactions intersect selection with visible rows", () => {
  const items = [{ id: "tx-1" }, { id: "tx-2" }, { id: "tx-3" }]

  assert.deepEqual(
    selectVisibleSelectedIds(items, ["tx-2", "tx-missing", "tx-1"]),
    ["tx-2", "tx-1"]
  )
  assert.deepEqual(selectVisibleSelectedIds([], ["tx-1"]), [])
  assert.deepEqual(selectVisibleSelectedIds(items, []), [])

  assert.deepEqual(
    selectSelectedTransactions(items, ["tx-3", "tx-missing", "tx-1"]),
    [{ id: "tx-1" }, { id: "tx-3" }]
  )
})

test("toggleSelectedId and selectAllIds update selection immutably", () => {
  assert.deepEqual(toggleSelectedId(["tx-1"], "tx-2", true), ["tx-1", "tx-2"])
  assert.deepEqual(toggleSelectedId(["tx-1"], "tx-1", true), ["tx-1"])
  assert.deepEqual(toggleSelectedId(["tx-1", "tx-2"], "tx-1", false), ["tx-2"])
  assert.deepEqual(toggleSelectedId(["tx-1"], "tx-9", false), ["tx-1"])

  assert.deepEqual(selectAllIds([], ["tx-1", "tx-2"], true), ["tx-1", "tx-2"])
  assert.deepEqual(selectAllIds(["tx-1"], ["tx-1", "tx-2"], false), [])
  assert.deepEqual(selectAllIds([], ["tx-1", "tx-2"], false), [])
})
