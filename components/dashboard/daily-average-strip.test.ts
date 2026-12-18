import assert from "node:assert/strict"
import test from "node:test"

import type { NumberFormatConfig } from "@/lib/number-format"
import {
  buildDailyAverageSeries,
  buildDailyAverageTooltipModel,
  formatDailyAverageDelta,
  formatDailyAverageValue,
  formatSettledRangeLabel,
  getDailyAverageLineSpecs,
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
    {
      date: "2026-12-01",
      expense_minor: 1000,
      income_minor: 0,
      net_minor: 1000,
    },
    {
      date: "2026-12-02",
      expense_minor: 2000,
      income_minor: 500,
      net_minor: 1500,
    },
    {
      date: "2026-12-03",
      expense_minor: 3000,
      income_minor: 1000,
      net_minor: 2000,
    },
    {
      date: "2026-12-04",
      expense_minor: 9999,
      income_minor: 0,
      net_minor: 9999,
    },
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
    {
      date: "2026-12-01",
      expense_minor: 500,
      income_minor: 1,
      net_minor: -500,
    },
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
    {
      date: "2026-12-01",
      expense_minor: 1000,
      income_minor: 200,
      net_minor: 800,
    },
    {
      date: "2026-12-02",
      expense_minor: 2000,
      income_minor: 400,
      net_minor: 1600,
    },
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
    {
      date: "2026-12-01",
      expense_minor: 1200,
      income_minor: 300,
      net_minor: 900,
    },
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

test("getDailyAverageLineSpecs orders active mode last and emphasizes it over inactive lines", () => {
  for (const activeMode of ["net", "expenses", "incomes"] as const) {
    const specs = getDailyAverageLineSpecs(activeMode)
    assert.equal(specs.length, 3)

    const activeSpec = specs[specs.length - 1]!
    const inactiveSpecs = specs.slice(0, -1)

    assert.equal(activeSpec.mode, activeMode)
    assert.equal(activeSpec.isActive, true)
    assert.equal(new Set(specs.map((spec) => spec.mode)).size, 3)

    for (const inactive of inactiveSpecs) {
      assert.equal(inactive.isActive, false)
      assert.ok(activeSpec.strokeWidth > inactive.strokeWidth)
      assert.ok(activeSpec.strokeOpacity > inactive.strokeOpacity)
    }
  }
})

test("buildDailyAverageTooltipModel returns all 3 averages, active delta, and handles day 1 / unsettled / negative net", () => {
  const series = buildDailyAverageSeries(
    [
      {
        date: "2026-12-01",
        expense_minor: 1000,
        income_minor: 2000,
        net_minor: -1000,
      },
      {
        date: "2026-12-02",
        expense_minor: 2000,
        income_minor: 500,
        net_minor: 1500,
      },
      {
        date: "2026-12-03",
        expense_minor: 500,
        income_minor: 0,
        net_minor: 500,
      },
    ],
    2
  )

  const day1 = buildDailyAverageTooltipModel(series[0]!, "net", "USD")
  assert.ok(day1)
  assert.equal(day1.date, "2026-12-01")
  assert.equal(day1.deltaText, null)
  assert.equal(day1.dayLabel, "Day's net")
  assert.equal(day1.formattedDayAmount, "-$10.00")
  assert.deepEqual(
    day1.rows.map((row) => ({
      mode: row.mode,
      formattedValue: row.formattedValue,
      isActive: row.isActive,
    })),
    [
      { mode: "net", formattedValue: "-$10.00", isActive: true },
      { mode: "expenses", formattedValue: "$10.00", isActive: false },
      { mode: "incomes", formattedValue: "$20.00", isActive: false },
    ]
  )

  const day2 = buildDailyAverageTooltipModel(series[1]!, "expenses", "USD")
  assert.ok(day2)
  assert.equal(day2.deltaText, "+$5.00/day")
  assert.equal(day2.dayLabel, "Day's expenses")
  assert.equal(day2.formattedDayAmount, "$20.00")
  assert.equal(day2.rows.find((row) => row.mode === "expenses")?.isActive, true)
  assert.equal(day2.rows.find((row) => row.mode === "net")?.isActive, false)

  assert.equal(buildDailyAverageTooltipModel(series[2]!, "net", "USD"), null)
})

const DOT_COMMA: NumberFormatConfig = {
  thousandSeparator: ".",
  decimalSeparator: ",",
}

test("daily average formatters and tooltip model apply non-default separators", () => {
  assert.equal(formatDailyAverageValue(123456, "USD", DOT_COMMA), "$1.234,56")
  assert.equal(formatDailyAverageValue(-123456, "USD", DOT_COMMA), "-$1.234,56")
  assert.equal(
    formatDailyAverageDelta(100050, "USD", DOT_COMMA),
    "+$1.000,50/day"
  )
  assert.equal(
    formatDailyAverageDelta(-100050, "USD", DOT_COMMA),
    "-$1.000,50/day"
  )

  const series = buildDailyAverageSeries(
    [
      {
        date: "2026-12-01",
        expense_minor: 100000,
        income_minor: 200000,
        net_minor: -100000,
      },
      {
        date: "2026-12-02",
        expense_minor: 300050,
        income_minor: 50000,
        net_minor: 250050,
      },
    ],
    2
  )

  const day2 = buildDailyAverageTooltipModel(
    series[1]!,
    "expenses",
    "USD",
    DOT_COMMA
  )
  assert.ok(day2)
  assert.equal(day2.deltaText, "+$1.000,25/day")
  assert.equal(day2.formattedDayAmount, "$3.000,50")
  assert.equal(
    day2.rows.find((row) => row.mode === "expenses")?.formattedValue,
    "$2.000,25"
  )
  assert.equal(
    day2.rows.find((row) => row.mode === "incomes")?.formattedValue,
    "$1.250,00"
  )
  assert.equal(
    day2.rows.find((row) => row.mode === "net")?.formattedValue,
    "$750,25"
  )
})
