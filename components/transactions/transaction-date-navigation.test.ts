import assert from "node:assert/strict"
import test from "node:test"

import { isCurrentMonthRange } from "./transaction-date-navigation"

test("isCurrentMonthRange returns true when active range matches today's month and isAllDates is false", () => {
  assert.equal(
    isCurrentMonthRange(
      { from: "2026-12-01", to: "2026-12-31" },
      "2026-12-09",
      false
    ),
    true
  )
})

test("isCurrentMonthRange returns false when isAllDates is true", () => {
  assert.equal(
    isCurrentMonthRange(
      { from: "2026-12-01", to: "2026-12-31" },
      "2026-12-09",
      true
    ),
    false
  )
})

test("isCurrentMonthRange returns false for a different month or partial range", () => {
  assert.equal(
    isCurrentMonthRange(
      { from: "2026-11-01", to: "2026-11-30" },
      "2026-12-09",
      false
    ),
    false
  )
  assert.equal(
    isCurrentMonthRange(
      { from: "2026-12-01", to: "2026-12-15" },
      "2026-12-09",
      false
    ),
    false
  )
})

test("isCurrentMonthRange returns false for invalid todayStr", () => {
  assert.equal(
    isCurrentMonthRange(
      { from: "2026-12-01", to: "2026-12-31" },
      "invalid",
      false
    ),
    false
  )
})
