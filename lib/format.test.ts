import assert from "node:assert/strict"
import { test } from "node:test"

import {
  dateTimeInputToUtcIso,
  formatTransactionAmount,
  transactionAmountPrefix,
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

test("transactionAmountPrefix and formatTransactionAmount format expense, income, and transfers", () => {
  const crossCurrencyTransfer = {
    kind: "transfer",
    amount_minor: 500000,
    currency: "IDR",
    destination_amount_minor: 3200,
    destination_currency: "USD",
  }

  assert.equal(transactionAmountPrefix("expense"), "")
  assert.equal(transactionAmountPrefix("income"), "+")
  assert.equal(transactionAmountPrefix("transfer"), "")
  assert.equal(
    formatTransactionAmount(crossCurrencyTransfer),
    "IDR\u00a0500,000 → $32.00"
  )
})
