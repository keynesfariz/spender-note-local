import assert from "node:assert/strict"
import { test } from "node:test"

import {
  dateTimeInputToUtcIso,
  formatSignedTransactionAmount,
  formatTransactionAmount,
  utcToTimeInputValue,
} from "./format"

test("time inputs can preserve local seconds across a date edit", () => {
  const timestamp = "1900-01-01T00:00:00Z"
  const timezone = "Asia/Jakarta"
  assert.equal(utcToTimeInputValue(timestamp, timezone), "07:07")
  const timeWithSeconds = utcToTimeInputValue(timestamp, timezone, true)
  assert.equal(timeWithSeconds, "07:07:12")
  assert.equal(
    dateTimeInputToUtcIso("1900-01-02", timeWithSeconds, timezone),
    "1900-01-02T00:00:00Z"
  )
})

test("formatSignedTransactionAmount prefixes expense and income while leaving transfers unsigned", () => {
  const expense = {
    kind: "expense",
    amount_minor: 4500,
    currency: "USD",
    destination_amount_minor: null,
    destination_currency: null,
  }
  const income = {
    kind: "income",
    amount_minor: 150000,
    currency: "USD",
    destination_amount_minor: null,
    destination_currency: null,
  }
  const sameCurrencyTransfer = {
    kind: "transfer",
    amount_minor: 50000,
    currency: "USD",
    destination_amount_minor: 50000,
    destination_currency: "USD",
  }
  const crossCurrencyTransfer = {
    kind: "transfer",
    amount_minor: 500000,
    currency: "IDR",
    destination_amount_minor: 3200,
    destination_currency: "USD",
  }

  assert.equal(formatSignedTransactionAmount(expense), "\u2212$45.00")
  assert.equal(formatSignedTransactionAmount(income), "+$1,500.00")
  assert.equal(formatSignedTransactionAmount(sameCurrencyTransfer), "$500.00")
  assert.equal(
    formatSignedTransactionAmount(crossCurrencyTransfer),
    "IDR\u00a0500,000 → $32.00"
  )
  assert.equal(formatTransactionAmount(expense), "$45.00")
  assert.equal(formatTransactionAmount(income), "$1,500.00")
  assert.equal(
    formatTransactionAmount(crossCurrencyTransfer),
    "IDR\u00a0500,000 → $32.00"
  )
})
