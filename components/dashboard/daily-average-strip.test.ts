import assert from "node:assert/strict"
import test from "node:test"

import {
  buildDailyAverageSeries,
  formatDailyAverageDelta,
  formatDailyAverageValue,
  formatSettledRangeLabel,
  getLatestDailyAvgIncomeMinor,
} from "./daily-average-strip"

test("formatSettledRangeLabel formats multi-day, singular, and empty settled ranges", () => {
  assert.equal(
    formatSettledRangeLabel("2026-12", 7),
    "Dec 1–7 · 7 settled days"
  )
  assert.equal(formatSettledRangeLabel("2026-12", 1), "Dec 1 · 1 settled day")
  assert.equal(formatSettledRangeLabel("2026-12", 0), "No settled days yet")
})

test("formatDailyAverageValue returns em-dash for null and formats signed minor units", () => {
  assert.equal(formatDailyAverageValue(null, "USD"), "—")
  assert.equal(formatDailyAverageValue(1250, "USD"), "$12.50")
  assert.equal(formatDailyAverageValue(-1250, "USD"), "-$12.50")
})

test("buildDailyAverageSeries computes cumulative averages, deltas, and null-pads unsettled days", () => {
  const daily = [
    { date: "2026-12-01", expense_minor: 1000, income_minor: 0, net_minor: 1000 },
    { date: "2026-12-02", expense_minor: 2000, income_minor: 500, net_minor: 1500 },
    { date: "2026-12-03", expense_minor: 3000, income_minor: 1000, net_minor: 2000 },
    { date: "2026-12-04", expense_minor: 9999, income_minor: 0, net_minor: 9999 },
  ]
  const result = buildDailyAverageSeries(daily, 3)

  assert.equal(result.length, 4)
  assert.deepEqual(
    result.map((point) => ({
      cumAvgExpenseMinor: point.cumAvgExpenseMinor,
      cumAvgIncomeMinor: point.cumAvgIncomeMinor,
      cumAvgNetMinor: point.cumAvgNetMinor,
      deltaExpenseMinor: point.deltaExpenseMinor,
      deltaIncomeMinor: point.deltaIncomeMinor,
      deltaNetMinor: point.deltaNetMinor,
    })),
    [
      {
        cumAvgExpenseMinor: 1000,
        cumAvgIncomeMinor: 0,
        cumAvgNetMinor: 1000,
        deltaExpenseMinor: null,
        deltaIncomeMinor: null,
        deltaNetMinor: null,
      },
      {
        cumAvgExpenseMinor: 1500,
        cumAvgIncomeMinor: 250,
        cumAvgNetMinor: 1250,
        deltaExpenseMinor: 500,
        deltaIncomeMinor: 250,
        deltaNetMinor: 250,
      },
      {
        cumAvgExpenseMinor: 2000,
        cumAvgIncomeMinor: 500,
        cumAvgNetMinor: 1500,
        deltaExpenseMinor: 500,
        deltaIncomeMinor: 250,
        deltaNetMinor: 250,
      },
      {
        cumAvgExpenseMinor: null,
        cumAvgIncomeMinor: null,
        cumAvgNetMinor: null,
        deltaExpenseMinor: null,
        deltaIncomeMinor: null,
        deltaNetMinor: null,
      },
    ]
  )

  assert.equal(getLatestDailyAvgIncomeMinor(result, 3), 500)
})

test("buildDailyAverageSeries rounds half away from zero like Go math.Round", () => {
  const daily = [
    { date: "2026-12-01", expense_minor: 500, income_minor: 1, net_minor: -500 },
    { date: "2026-12-02", expense_minor: 0, income_minor: 0, net_minor: 0 },
    { date: "2026-12-03", expense_minor: 0, income_minor: 0, net_minor: 0 },
  ]
  const result = buildDailyAverageSeries(daily, 3)
  assert.equal(result[1]?.cumAvgIncomeMinor, 1)
  assert.equal(result[2]?.cumAvgExpenseMinor, 167)
  assert.equal(result[2]?.cumAvgNetMinor, -167)
})

test("buildDailyAverageSeries handles settledDays bounds and empty series", () => {
  const daily = [
    { date: "2026-12-01", expense_minor: 1000, income_minor: 200, net_minor: 800 },
    { date: "2026-12-02", expense_minor: 2000, income_minor: 400, net_minor: 1600 },
  ]

  const full = buildDailyAverageSeries(daily, 2)
  assert.equal(full[1]?.cumAvgExpenseMinor, 1500)
  assert.equal(getLatestDailyAvgIncomeMinor(full, 2), 300)

  const clamped = buildDailyAverageSeries(daily, 10)
  assert.equal(clamped[1]?.cumAvgExpenseMinor, 1500)
  assert.equal(getLatestDailyAvgIncomeMinor(clamped, 10), 300)

  const empty = buildDailyAverageSeries([], 3)
  assert.equal(empty.length, 0)
  assert.equal(getLatestDailyAvgIncomeMinor(empty, 3), null)
})

test("buildDailyAverageSeries handles 0 and 1 settled days", () => {
  const daily = [
    { date: "2026-12-01", expense_minor: 1200, income_minor: 300, net_minor: 900 },
    { date: "2026-12-02", expense_minor: 400, income_minor: 0, net_minor: 400 },
  ]

  const zero = buildDailyAverageSeries(daily, 0)
  assert.equal(zero[0]?.cumAvgExpenseMinor, null)
  assert.equal(getLatestDailyAvgIncomeMinor(zero, 0), null)

  const one = buildDailyAverageSeries(daily, 1)
  assert.equal(one[0]?.cumAvgExpenseMinor, 1200)
  assert.equal(one[0]?.deltaExpenseMinor, null)
  assert.equal(one[1]?.cumAvgExpenseMinor, null)
  assert.equal(getLatestDailyAvgIncomeMinor(one, 1), 300)
})

test("formatDailyAverageDelta formats signed deltas and returns null for null", () => {
  assert.equal(formatDailyAverageDelta(null, "USD"), null)
  assert.equal(formatDailyAverageDelta(310, "USD"), "+$3.10/day")
  assert.equal(formatDailyAverageDelta(-125, "USD"), "-$1.25/day")
  assert.equal(formatDailyAverageDelta(0, "USD"), "$0.00/day")
})
