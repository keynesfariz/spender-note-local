import assert from "node:assert/strict"
import { test } from "node:test"

import {
  appendTransactionFilterParams,
  buildTransactionsSearchParams,
  bulkUpdateTransactionsApi,
  combineTransactionsApi,
  duplicateMergeTransactionsApi,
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

test("appendTransactionFilterParams and buildTransactionsSearchParams serialize sort only when present", () => {
  const sp = new URLSearchParams()
  appendTransactionFilterParams(sp, { sort: "amount_asc" })
  assert.equal(sp.toString(), "sort=amount_asc")

  const defaultSp = buildTransactionsSearchParams({
    ledgerRange: "dates",
    page: 1,
    pageSize: 25,
  })
  assert.equal(defaultSp.get("sort"), null)

  const sortedSp = buildTransactionsSearchParams({
    ledgerRange: "dates",
    sort: "amount_desc",
    page: 1,
    pageSize: 25,
  })
  assert.equal(sortedSp.get("sort"), "amount_desc")
})

type CapturedRequest = { url: string; init?: RequestInit }

function installFetchMock(): CapturedRequest[] {
  const captured: CapturedRequest[] = []
  const original = globalThis.fetch
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    captured.push({ url: String(input), init })
    return {
      ok: true,
      status: 200,
      json: async () => ({}),
    } as Response
  }
  test.after(() => {
    globalThis.fetch = original
  })
  return captured
}

test("bulkUpdateTransactionsApi sends only supplied keys preserving account_id null and tag_ids []", async () => {
  const captured = installFetchMock()
  await bulkUpdateTransactionsApi({
    transactionIds: ["tx-1", "tx-2"],
    account_id: null,
    tag_ids: [],
  })

  assert.equal(captured[0]?.url, "/api/transactions/bulk")
  assert.equal(captured[0]?.init?.method, "POST")
  assert.deepEqual(JSON.parse(String(captured[0]?.init?.body)), {
    transactionIds: ["tx-1", "tx-2"],
    account_id: null,
    tag_ids: [],
  })
})

test("bulkUpdateTransactionsApi sends category and markReviewed when supplied", async () => {
  const captured = installFetchMock()
  await bulkUpdateTransactionsApi({
    transactionIds: ["tx-1"],
    category: "Transport",
    markReviewed: true,
  })

  assert.deepEqual(JSON.parse(String(captured[0]?.init?.body)), {
    transactionIds: ["tx-1"],
    category: "Transport",
    markReviewed: true,
  })
})

test("bulkUpdateTransactionsApi sends expectedUpdatedAt only when supplied", async () => {
  const captured = installFetchMock()
  await bulkUpdateTransactionsApi({
    transactionIds: ["tx-1", "tx-2"],
    category: "Transport",
    expectedUpdatedAt: {
      "tx-1": "2026-11-24T01:00:00Z",
      "tx-2": "2026-11-24T02:00:00Z",
    },
  })
  await bulkUpdateTransactionsApi({
    transactionIds: ["tx-1"],
    category: "Transport",
  })

  assert.deepEqual(JSON.parse(String(captured[0]?.init?.body)), {
    transactionIds: ["tx-1", "tx-2"],
    category: "Transport",
    expectedUpdatedAt: {
      "tx-1": "2026-11-24T01:00:00Z",
      "tx-2": "2026-11-24T02:00:00Z",
    },
  })
  assert.deepEqual(JSON.parse(String(captured[1]?.init?.body)), {
    transactionIds: ["tx-1"],
    category: "Transport",
  })
})

test("duplicateMergeTransactionsApi omits account_id when not supplied", async () => {
  const captured = installFetchMock()
  await duplicateMergeTransactionsApi({
    keepTransactionId: "tx-1",
    dropTransactionId: "tx-2",
  })

  assert.equal(captured[0]?.url, "/api/transactions/merge")
  assert.deepEqual(JSON.parse(String(captured[0]?.init?.body)), {
    mode: "duplicate",
    keepTransactionId: "tx-1",
    dropTransactionId: "tx-2",
  })
})

test("duplicateMergeTransactionsApi sends account_id only when supplied including null", async () => {
  const captured = installFetchMock()
  await duplicateMergeTransactionsApi({
    keepTransactionId: "tx-1",
    dropTransactionId: "tx-2",
    account_id: null,
  })
  await duplicateMergeTransactionsApi({
    keepTransactionId: "tx-1",
    dropTransactionId: "tx-2",
    account_id: "acc-9",
  })

  assert.deepEqual(JSON.parse(String(captured[0]?.init?.body)), {
    mode: "duplicate",
    keepTransactionId: "tx-1",
    dropTransactionId: "tx-2",
    account_id: null,
  })
  assert.deepEqual(JSON.parse(String(captured[1]?.init?.body)), {
    mode: "duplicate",
    keepTransactionId: "tx-1",
    dropTransactionId: "tx-2",
    account_id: "acc-9",
  })
})

test("duplicateMergeTransactionsApi sends expectedUpdatedAt only when supplied", async () => {
  const captured = installFetchMock()
  await duplicateMergeTransactionsApi({
    keepTransactionId: "tx-1",
    dropTransactionId: "tx-2",
    expectedUpdatedAt: {
      "tx-1": "2026-11-24T01:00:00Z",
      "tx-2": "2026-11-24T02:00:00Z",
    },
  })

  assert.deepEqual(JSON.parse(String(captured[0]?.init?.body)), {
    mode: "duplicate",
    keepTransactionId: "tx-1",
    dropTransactionId: "tx-2",
    expectedUpdatedAt: {
      "tx-1": "2026-11-24T01:00:00Z",
      "tx-2": "2026-11-24T02:00:00Z",
    },
  })
})

test("combineTransactionsApi sends expectedUpdatedAt only when supplied", async () => {
  const captured = installFetchMock()
  const base = {
    transactionIds: ["tx-1", "tx-2"],
    remark: "Combined",
    occurred_at_utc: "2026-11-24T01:00:00Z",
  }
  await combineTransactionsApi({
    ...base,
    expectedUpdatedAt: {
      "tx-1": "2026-11-24T01:00:00Z",
      "tx-2": "2026-11-24T02:00:00Z",
    },
  })
  await combineTransactionsApi(base)

  assert.equal(captured[0]?.url, "/api/transactions/merge")
  assert.deepEqual(JSON.parse(String(captured[0]?.init?.body)), {
    mode: "combine",
    ...base,
    expectedUpdatedAt: {
      "tx-1": "2026-11-24T01:00:00Z",
      "tx-2": "2026-11-24T02:00:00Z",
    },
  })
  assert.deepEqual(JSON.parse(String(captured[1]?.init?.body)), {
    mode: "combine",
    ...base,
  })
})
