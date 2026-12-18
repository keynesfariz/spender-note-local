import assert from "node:assert/strict"
import { test } from "node:test"

import {
  DEFAULT_NUMBER_FORMAT,
  applySeparatorAwareDelete,
  formatLiveAmountEdit,
  minorToFormattedInput,
  parseFormattedAmountToMinor,
  parseSmartPastedAmount,
  resolveSeparatorSelection,
  type NumberFormatConfig,
} from "./number-format"
import { formatMinorCompact, formatMinorCurrency } from "./format"

const DOT_COMMA: NumberFormatConfig = {
  thousandSeparator: ".",
  decimalSeparator: ",",
}
const SPACE_DOT: NumberFormatConfig = {
  thousandSeparator: " ",
  decimalSeparator: ".",
}
const APOSTROPHE_DOT: NumberFormatConfig = {
  thousandSeparator: "'",
  decimalSeparator: ".",
}
const NONE_DOT: NumberFormatConfig = {
  thousandSeparator: "",
  decimalSeparator: ".",
}

test("live edit regroups IDR amount when appending a zero without losing digits", () => {
  const res = formatLiveAmountEdit("30,0000", 7, {
    currency: "IDR",
    config: DEFAULT_NUMBER_FORMAT,
  })
  assert.deepEqual(res, { value: "300,000", caret: 7 })
  assert.equal(
    parseFormattedAmountToMinor(res.value, "IDR", DEFAULT_NUMBER_FORMAT, {
      requirePositive: true,
    }),
    300000
  )
})

test("live edit preserves caret on mid-string insertions and space separator", () => {
  assert.deepEqual(
    formatLiveAmountEdit("1300,000", 1, {
      currency: "IDR",
      config: DEFAULT_NUMBER_FORMAT,
    }),
    { value: "1,300,000", caret: 1 }
  )
  assert.deepEqual(
    formatLiveAmountEdit("10 0000", 7, {
      currency: "IDR",
      config: SPACE_DOT,
    }),
    { value: "100 000", caret: 7 }
  )
})

test("separator-aware delete removes neighboring digit when caret is adjacent to thousand separator", () => {
  assert.deepEqual(
    applySeparatorAwareDelete("30,000", 3, "backward", {
      currency: "IDR",
      config: DEFAULT_NUMBER_FORMAT,
    }),
    { value: "3,000", caret: 1 }
  )
  assert.deepEqual(
    applySeparatorAwareDelete("30,000", 2, "forward", {
      currency: "IDR",
      config: DEFAULT_NUMBER_FORMAT,
    }),
    { value: "3,000", caret: 3 }
  )
  assert.equal(
    applySeparatorAwareDelete("30000", 2, "backward", {
      currency: "IDR",
      config: NONE_DOT,
    }),
    null
  )
})

test("live edit enforces currency decimal exponent and allowNegative flag", () => {
  assert.deepEqual(
    formatLiveAmountEdit("30,000.", 7, {
      currency: "IDR",
      config: DEFAULT_NUMBER_FORMAT,
      allowNegative: false,
    }),
    { value: "30,000", caret: 6 }
  )
  assert.deepEqual(
    formatLiveAmountEdit("-30,000", 7, {
      currency: "IDR",
      config: DEFAULT_NUMBER_FORMAT,
      allowNegative: false,
    }),
    { value: "30,000", caret: 6 }
  )
  assert.deepEqual(
    formatLiveAmountEdit(".50", 3, {
      currency: "USD",
      config: DEFAULT_NUMBER_FORMAT,
    }),
    { value: "0.50", caret: 4 }
  )
  assert.deepEqual(
    formatLiveAmountEdit("12.34.5", 7, {
      currency: "USD",
      config: DEFAULT_NUMBER_FORMAT,
    }),
    { value: "12.34", caret: 5 }
  )
  assert.deepEqual(
    formatLiveAmountEdit("-500000", 7, {
      currency: "IDR",
      config: DEFAULT_NUMBER_FORMAT,
      allowNegative: true,
    }),
    { value: "-500,000", caret: 8 }
  )
})

test("smart paste normalizes bank formats across conventions and handles sign/invalid input", () => {
  assert.equal(
    parseSmartPastedAmount("Rp 30.000", "IDR", {
      config: DEFAULT_NUMBER_FORMAT,
    }),
    "30,000"
  )
  assert.equal(
    parseSmartPastedAmount("IDR 24,500.00", "IDR", {
      config: DEFAULT_NUMBER_FORMAT,
    }),
    "24,500"
  )
  assert.equal(
    parseSmartPastedAmount("-Rp 30.000", "IDR", {
      config: DEFAULT_NUMBER_FORMAT,
      allowNegative: false,
    }),
    "30,000"
  )
  assert.equal(
    parseSmartPastedAmount("Rp -30.000", "IDR", {
      config: SPACE_DOT,
      allowNegative: true,
    }),
    "-30 000"
  )
  assert.equal(
    parseSmartPastedAmount("10\u00A0000", "IDR", {
      config: DEFAULT_NUMBER_FORMAT,
    }),
    "10,000"
  )
  assert.equal(
    parseSmartPastedAmount("10\u2019000.50", "USD", {
      config: DOT_COMMA,
    }),
    "10.000,50"
  )
  assert.equal(
    parseSmartPastedAmount("not-a-number", "IDR", {
      config: DEFAULT_NUMBER_FORMAT,
    }),
    null
  )
})

test("resolveSeparatorSelection auto-swaps on collision and preserves non-colliding pairs", () => {
  assert.deepEqual(
    resolveSeparatorSelection(DEFAULT_NUMBER_FORMAT, "thousand", "."),
    {
      next: { thousandSeparator: ".", decimalSeparator: "," },
      swappedField: "decimal",
    }
  )
  assert.deepEqual(resolveSeparatorSelection(DOT_COMMA, "thousand", " "), {
    next: { thousandSeparator: " ", decimalSeparator: "," },
    swappedField: null,
  })
  assert.deepEqual(
    resolveSeparatorSelection(DEFAULT_NUMBER_FORMAT, "decimal", ","),
    {
      next: { thousandSeparator: ".", decimalSeparator: "," },
      swappedField: "thousand",
    }
  )
})

test("display formatters apply configured separators without altering currency symbols", () => {
  assert.equal(formatMinorCurrency(10000, "IDR", DOT_COMMA), "IDR\u00A010.000")
  assert.equal(formatMinorCurrency(1000050, "USD", DOT_COMMA), "$10.000,50")
  assert.equal(formatMinorCurrency(10000, "IDR", SPACE_DOT), "IDR\u00A010 000")
  assert.equal(formatMinorCurrency(1000050, "USD", SPACE_DOT), "$10 000.50")
  assert.equal(
    formatMinorCurrency(10000, "IDR", APOSTROPHE_DOT),
    "IDR\u00A010'000"
  )
  assert.equal(formatMinorCurrency(10000, "IDR", NONE_DOT), "IDR\u00A010000")
  assert.equal(formatMinorCompact(30500, "IDR", DOT_COMMA), "30,5K")
  assert.equal(formatMinorCompact(30500, "IDR", SPACE_DOT), "30.5K")
})

test("parseFormattedAmountToMinor and minorToFormattedInput enforce precision and positivity", () => {
  assert.equal(minorToFormattedInput(30000, "IDR", SPACE_DOT), "30 000")
  assert.equal(minorToFormattedInput(-500000, "IDR", DOT_COMMA), "-500.000")
  assert.equal(minorToFormattedInput(1250, "USD", DOT_COMMA), "12,50")
  assert.equal(
    parseFormattedAmountToMinor("30,0000", "IDR", DEFAULT_NUMBER_FORMAT),
    300000
  )
  assert.equal(
    parseFormattedAmountToMinor("-500.000", "IDR", DOT_COMMA),
    -500000
  )
  assert.equal(
    parseFormattedAmountToMinor("10 000.50", "USD", SPACE_DOT),
    1000050
  )
  assert.equal(parseFormattedAmountToMinor("10000", "IDR", NONE_DOT), 10000)
  assert.throws(
    () => parseFormattedAmountToMinor("12.345", "USD", DEFAULT_NUMBER_FORMAT),
    /at most 2/
  )
  assert.throws(
    () => parseFormattedAmountToMinor("12.50", "IDR", DEFAULT_NUMBER_FORMAT),
    /at most 0/
  )
  assert.throws(
    () =>
      parseFormattedAmountToMinor("0", "IDR", DEFAULT_NUMBER_FORMAT, {
        requirePositive: true,
      }),
    /greater than zero/
  )
  assert.throws(
    () =>
      parseFormattedAmountToMinor("-100", "IDR", DEFAULT_NUMBER_FORMAT, {
        requirePositive: true,
      }),
    /greater than zero/
  )
})

test("amount entry and display use the shared currency precision for 0, 3, and 4 decimals", () => {
  assert.equal(
    parseFormattedAmountToMinor("100", "CLP", DEFAULT_NUMBER_FORMAT),
    100
  )
  assert.equal(minorToFormattedInput(100, "CLP", DEFAULT_NUMBER_FORMAT), "100")
  assert.equal(
    parseFormattedAmountToMinor("1.234", "LYD", DEFAULT_NUMBER_FORMAT),
    1234
  )
  assert.equal(
    minorToFormattedInput(1234, "LYD", DEFAULT_NUMBER_FORMAT),
    "1.234"
  )
  assert.equal(
    parseFormattedAmountToMinor("1.2345", "CLF", DEFAULT_NUMBER_FORMAT),
    12345
  )
  assert.equal(
    minorToFormattedInput(12345, "CLF", DEFAULT_NUMBER_FORMAT),
    "1.2345"
  )
})

test("editing preserves exact minor units near the safe integer limit", () => {
  const amount = 9_007_199_254_740_990
  assert.equal(minorToFormattedInput(amount, "USD"), "90,071,992,547,409.90")
  assert.equal(formatMinorCurrency(amount, "USD"), "$90,071,992,547,409.90")
  assert.equal(
    formatMinorCurrency(amount, "USD", DOT_COMMA),
    "$90.071.992.547.409,90"
  )
  for (const currency of ["JPY", "USD", "LYD", "CLF"]) {
    for (const minor of [amount, -amount, 1, 0]) {
      const input = minorToFormattedInput(minor, currency, DOT_COMMA)
      assert.equal(
        parseFormattedAmountToMinor(input, currency, DOT_COMMA),
        minor
      )
    }
  }
})

test("paste handles currency suffixes and ambiguous single groups", () => {
  const config = DOT_COMMA
  assert.equal(
    parseSmartPastedAmount("1.234,56 €", "EUR", { config }),
    "1.234,56"
  )
  assert.equal(parseSmartPastedAmount("1.234", "EUR", { config }), "1.234")
  assert.equal(parseSmartPastedAmount("1,234", "LYD", { config }), "1,234")
  assert.equal(parseSmartPastedAmount("1,234", "EUR", { config }), null)
  assert.equal(
    parseSmartPastedAmount("1.234", "USD", { config: DEFAULT_NUMBER_FORMAT }),
    null
  )
})
