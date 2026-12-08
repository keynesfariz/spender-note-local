import assert from "node:assert/strict"
import { test } from "node:test"

import {
  appendTransactionFilterParams,
  buildTransactionsSearchParams,
} from "./transactions"

test("appendTransactionFilterParams appends populated filter fields and maps destinationAccountType", () => {
  const sp = new URLSearchParams()
  appendTransactionFilterParams(sp, {
    month: "2026-11",
    category: "Food & Drink",
    tag: "coffee",
    accountId: "acc-1",
    kind: "transfer",
    destinationAccountType: "credit_card",
    sourceType: "gmail",
    search: "latte",
    unreviewedOnly: true,
  })

  assert.equal(
    sp.toString(),
    "month=2026-11&category=Food+%26+Drink&tag=coffee&accountId=acc-1&kind=transfer&destination_account_type=credit_card&sourceType=gmail&search=latte&unreviewedOnly=true"
  )
})

test("appendTransactionFilterParams omits empty and falsy filter fields", () => {
  const sp = new URLSearchParams()
  appendTransactionFilterParams(sp, {
    category: "",
    unreviewedOnly: false,
  })

  assert.equal(sp.toString(), "")
})

test("buildTransactionsSearchParams serializes ledger range, filters, and pagination in order", () => {
  const sp = buildTransactionsSearchParams({
    ledgerRange: "dates",
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    category: "Travel",
    page: 2,
    pageSize: 25,
  })

  assert.equal(
    sp.toString(),
    "ledgerRange=dates&startDate=2026-11-01&endDate=2026-11-30&category=Travel&page=2&pageSize=25"
  )
})

test("buildTransactionsSearchParams returns empty search params when params are omitted", () => {
  assert.equal(buildTransactionsSearchParams().toString(), "")
})
