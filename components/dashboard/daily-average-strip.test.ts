import assert from "node:assert/strict"
import test from "node:test"

import {
  formatDailyAverageValue,
  formatSettledRangeLabel,
} from "./daily-average-strip"

test("formatSettledRangeLabel formats multi-day settled range", () => {
  assert.equal(
    formatSettledRangeLabel("2026-12", 7),
    "Dec 1–7 · 7 settled days"
  )
})

test("formatSettledRangeLabel formats singular settled day", () => {
  assert.equal(
    formatSettledRangeLabel("2026-12", 1),
    "Dec 1 · 1 settled day"
  )
})

test("formatSettledRangeLabel returns empty-state copy when settledDays is 0", () => {
  assert.equal(formatSettledRangeLabel("2026-12", 0), "No settled days yet")
})

test("formatDailyAverageValue returns em-dash for null and formats signed minor units", () => {
  assert.equal(formatDailyAverageValue(null, "USD"), "—")
  assert.equal(formatDailyAverageValue(1250, "USD"), "$12.50")
  assert.equal(formatDailyAverageValue(-1250, "USD"), "-$12.50")
})
