import assert from "node:assert/strict"
import { test } from "node:test"

import {
  executeReviewAction,
  getReviewPosition,
  locateTransactionInLedger,
  resolveEffectiveReviewPosition,
} from "./transaction-review"

function page(number: number, ids: string[], totalCount: number) {
  return {
    page: number,
    pageSize: 2,
    totalCount,
    items: ids.map((id) => ({
      id,
      occurred_at_utc: "2026-11-25T00:00:00Z",
      created_at_utc: "2026-11-25T00:00:00Z",
    })),
  }
}

test("review navigation uses the neighboring page in either direction", async () => {
  const first = page(1, ["d", "c"], 4)
  const second = page(2, ["b", "a"], 4)
  const load = async (number: number) => (number === 1 ? first : second)
  const lastOnFirst = getReviewPosition(first, "c")!
  const firstOnSecond = getReviewPosition(second, "b")!

  const nextResult = await executeReviewAction({
    action: { direction: "next" },
    position: lastOnFirst,
    heldPosition: null,
    livePosition: lastOnFirst,
    currentPage: first,
    loadPage: load,
    isCurrent: () => true,
  })
  assert.equal(nextResult.kind, "move")
  if (nextResult.kind === "move") {
    assert.equal(nextResult.destination.row.id, "b")
  }

  const prevResult = await executeReviewAction({
    action: { direction: "previous" },
    position: firstOnSecond,
    heldPosition: null,
    livePosition: firstOnSecond,
    currentPage: second,
    loadPage: load,
    isCurrent: () => true,
  })
  assert.equal(prevResult.kind, "move")
  if (prevResult.kind === "move") {
    assert.equal(prevResult.destination.row.id, "c")
  }

  assert.equal(getReviewPosition(first, "d")?.previous, null)
  assert.equal(getReviewPosition(second, "a")?.next, null)
})

test("write-and-advance follows captured next ID when marking shifts the page", async () => {
  const first = page(1, ["d", "c"], 4)
  const secondBefore = page(2, ["b", "a"], 4)
  const firstAfterMark = page(1, ["d", "b"], 3)
  const secondAfterMark = page(2, ["a"], 3)
  let marked = false
  const position = getReviewPosition(first, "c")!

  const result = await executeReviewAction({
    action: {
      direction: "next",
      write: async () => {
        marked = true
      },
    },
    position,
    heldPosition: null,
    livePosition: position,
    currentPage: first,
    loadPage: async (number) =>
      marked
        ? number === 1
          ? firstAfterMark
          : secondAfterMark
        : number === 1
          ? first
          : secondBefore,
    isCurrent: () => true,
  })

  assert.equal(result.kind, "saved_and_move")
  if (result.kind === "saved_and_move") {
    assert.equal(result.destination.row.id, "b")
  }
})

test("previous recovers neighbor via heldPosition when a date edit shifts it to a later page", async () => {
  const secondBefore = page(2, ["b", "a"], 4)
  const firstAfterEdit = page(1, ["d", "b"], 4)
  firstAfterEdit.items[0].occurred_at_utc = "2026-11-26T00:00:00Z"
  const secondAfterEdit = page(2, ["c", "a"], 4)
  const position = getReviewPosition(secondBefore, "b")!

  const saved = await executeReviewAction({
    action: { write: async () => {} },
    position,
    heldPosition: null,
    livePosition: position,
    currentPage: secondBefore,
    loadPage: async (number) =>
      number === 1 ? firstAfterEdit : secondAfterEdit,
    isCurrent: () => true,
  })
  assert.equal(saved.kind, "saved")
  if (saved.kind !== "saved") return

  const prev = await executeReviewAction({
    action: { direction: "previous" },
    position: saved.savedPosition,
    heldPosition: saved.savedPosition,
    livePosition: null,
    currentPage: secondAfterEdit,
    loadPage: async (number) =>
      number === 1 ? firstAfterEdit : secondAfterEdit,
    isCurrent: () => true,
  })
  assert.equal(prev.kind, "move")
  if (prev.kind === "move") {
    assert.equal(prev.destination.row.id, "c")
  }
})

test("navigation finds the shifted successor when a standalone save did not read its page", async () => {
  const first = page(1, ["d", "c"], 4)
  const firstAfterMark = page(1, ["d", "b"], 3)
  const secondAfterMark = page(2, ["a"], 3)
  const position = getReviewPosition(first, "c")!

  const result = await executeReviewAction({
    action: { direction: "next" },
    position,
    heldPosition: position,
    livePosition: null,
    currentPage: firstAfterMark,
    loadPage: async (number) =>
      number === 1 ? firstAfterMark : secondAfterMark,
    isCurrent: () => true,
  })

  assert.equal(result.kind, "move")
  if (result.kind === "move") {
    assert.equal(result.destination.row.id, "b")
  }
})

test("locateTransactionInLedger binary-searches descending pages and respects cancellation", async () => {
  const pages = new Map([
    [1, page(1, ["h", "g"], 8)],
    [2, page(2, ["f", "e"], 8)],
    [3, page(3, ["d", "c"], 8)],
    [4, page(4, ["b", "a"], 8)],
  ])
  const visited: number[] = []
  const load = async (num: number) => {
    visited.push(num)
    return pages.get(num)!
  }

  const targetRow = {
    id: "c",
    occurred_at_utc: "2026-11-25T00:00:00Z",
    created_at_utc: "2026-11-25T00:00:00Z",
  }
  const found = await locateTransactionInLedger("c", targetRow, load)
  assert.equal(found?.page, 3)
  assert.equal(found?.row.id, "c")
  assert.deepEqual(visited, [1, 3])

  let cancelled = false
  const cancelledVisits: number[] = []
  const cancelledResult = await locateTransactionInLedger(
    "a",
    undefined,
    async (num) => {
      cancelledVisits.push(num)
      cancelled = true
      return pages.get(num)!
    },
    () => cancelled
  )
  assert.equal(cancelledResult, null)
  assert.deepEqual(cancelledVisits, [1])
})

test("resolveEffectiveReviewPosition prefers livePosition only when row stays in place", () => {
  const first = page(1, ["d", "c"], 4)
  const held = getReviewPosition(first, "d")!
  const refreshedInPlace = getReviewPosition(page(1, ["d", "c"], 4), "d")!
  const shifted = getReviewPosition(page(1, ["x", "d"], 4), "d")!

  assert.equal(
    resolveEffectiveReviewPosition({
      scopeMatches: false,
      heldPosition: held,
      livePosition: refreshedInPlace,
      resolvedPosition: null,
      initialPosition: held,
    }),
    null
  )
  assert.equal(
    resolveEffectiveReviewPosition({
      scopeMatches: true,
      heldPosition: held,
      livePosition: shifted,
      resolvedPosition: null,
      initialPosition: held,
    }),
    held
  )
  assert.equal(
    resolveEffectiveReviewPosition({
      scopeMatches: true,
      heldPosition: held,
      livePosition: refreshedInPlace,
      resolvedPosition: null,
      initialPosition: null,
    }),
    refreshedInPlace
  )
})

test("executeReviewAction handles write failure and post-save neighbor errors", async () => {
  const first = page(1, ["d", "c"], 4)
  const second = page(2, ["b", "a"], 4)
  const position = getReviewPosition(first, "c")!

  const writeFailed = await executeReviewAction({
    action: {
      direction: "next",
      write: async () => {
        throw new Error("validation")
      },
    },
    position,
    heldPosition: null,
    livePosition: position,
    currentPage: first,
    loadPage: async (n) => (n === 1 ? first : second),
    isCurrent: () => true,
  })
  assert.equal(writeFailed.kind, "noop")

  let calls = 0
  const savedWithError = await executeReviewAction({
    action: { direction: "next", write: async () => {} },
    position,
    heldPosition: null,
    livePosition: position,
    currentPage: first,
    loadPage: async (n) => {
      calls += 1
      if (calls === 1) return n === 1 ? first : second
      throw new Error("network down")
    },
    isCurrent: () => true,
  })
  assert.equal(savedWithError.kind, "saved_with_error")
})
