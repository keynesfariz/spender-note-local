import assert from "node:assert/strict"
import { test } from "node:test"

import type {
  AccountSummary,
  TransactionListItem,
} from "@/lib/api/types.generated"
import {
  DEFAULT_NUMBER_FORMAT,
  type NumberFormatConfig,
} from "@/lib/number-format"
import {
  buildTransferItem,
  initialDraft,
  type TransferTarget,
} from "./transfer-draft"

const DOT_COMMA: NumberFormatConfig = {
  thousandSeparator: ".",
  decimalSeparator: ",",
}

function makeAccount(overrides: Partial<AccountSummary> = {}): AccountSummary {
  return {
    id: "acc-1",
    name: "Checking",
    type: "bank",
    currency: "USD",
    institution: null,
    last4: null,
    is_archived: 0,
    created_at_utc: "2026-01-01T00:00:00.000Z",
    updated_at_utc: "2026-01-01T00:00:00.000Z",
    ...overrides,
  } as AccountSummary
}

function makeTx(
  overrides: Partial<TransactionListItem> = {}
): TransactionListItem {
  return {
    id: "tx-1",
    kind: "transfer",
    account_id: "acc-1",
    destination_account_id: "acc-2",
    amount_minor: 12500,
    currency: "USD",
    destination_amount_minor: 12500,
    destination_currency: "USD",
    occurred_at_utc: "2026-11-15T10:30:00.000Z",
    source_posted_at_utc: null,
    destination_posted_at_utc: null,
    note: "Monthly transfer",
    ...overrides,
  } as TransactionListItem
}

test("initialDraft initializes from target without transaction", () => {
  const target: TransferTarget = {
    amountMinor: 5000,
    currency: "USD",
    occurredAtUtc: "2026-11-15T10:30:00.000Z",
  }
  const draft = initialDraft(target, "UTC", DEFAULT_NUMBER_FORMAT)

  assert.equal(draft.mode, "record")
  assert.equal(draft.from, "")
  assert.equal(draft.to, "")
  assert.equal(draft.amount, "50.00")
  assert.equal(draft.received, "")
  assert.deepEqual(draft.dateTime, { date: "2026-11-15", time: "10:30:00" })
  assert.deepEqual(draft.sourcePosted, { date: "", time: "" })
  assert.deepEqual(draft.destinationPosted, { date: "", time: "" })
  assert.equal(draft.note, "")
  assert.equal(draft.matchId, "")
})

test("initialDraft initializes from an existing transfer transaction", () => {
  const tx = makeTx({
    destination_amount_minor: 1900000,
    destination_currency: "IDR",
    source_posted_at_utc: "2026-11-16T08:00:00.000Z",
  })
  const draft = initialDraft({ transaction: tx }, "UTC", DEFAULT_NUMBER_FORMAT)

  assert.equal(draft.from, "acc-1")
  assert.equal(draft.to, "acc-2")
  assert.equal(draft.amount, "125.00")
  assert.equal(draft.received, "1,900,000")
  assert.deepEqual(draft.dateTime, { date: "2026-11-15", time: "10:30:00" })
  assert.deepEqual(draft.sourcePosted, { date: "2026-11-16", time: "08:00:00" })
  assert.equal(draft.note, "Monthly transfer")
})

test("buildTransferItem builds a same-currency record transfer", () => {
  const accounts = [
    makeAccount({ id: "acc-1", currency: "USD" }),
    makeAccount({ id: "acc-2", currency: "USD" }),
  ]
  const target: TransferTarget = {
    occurredAtUtc: "2026-11-15T10:30:00.000Z",
  }
  const draft = {
    ...initialDraft(target, "UTC", DEFAULT_NUMBER_FORMAT),
    from: "acc-1",
    to: "acc-2",
    amount: "42.50",
    note: "  Savings  ",
  }

  const item = buildTransferItem(
    target,
    draft,
    accounts,
    undefined,
    "UTC",
    DEFAULT_NUMBER_FORMAT
  )

  assert.equal(item.action, "record")
  if (item.action !== "record") return
  assert.equal(item.account_id, "acc-1")
  assert.equal(item.destination_account_id, "acc-2")
  assert.equal(item.amount_minor, 4250)
  assert.equal(item.destination_amount_minor, 4250)
  assert.equal(item.occurred_at_utc, "2026-11-15T10:30:00.000Z")
  assert.equal(item.note, "Savings")
  assert.equal(item.request_id, draft.requestId)
  assert.equal(item.id, undefined)
})

test("buildTransferItem builds a cross-currency edit transfer", () => {
  const accounts = [
    makeAccount({ id: "acc-1", currency: "USD" }),
    makeAccount({ id: "acc-2", currency: "IDR" }),
  ]
  const tx = makeTx({
    destination_amount_minor: 2000000,
    destination_currency: "IDR",
  })
  const target: TransferTarget = { transaction: tx }
  const draft = {
    ...initialDraft(target, "UTC", DEFAULT_NUMBER_FORMAT),
    amount: "100.00",
    received: "1,600,000",
    note: "   ",
  }

  const item = buildTransferItem(
    target,
    draft,
    accounts,
    undefined,
    "UTC",
    DEFAULT_NUMBER_FORMAT
  )

  assert.equal(item.action, "record")
  if (item.action !== "record") return
  assert.equal(item.id, "tx-1")
  assert.equal(item.request_id, undefined)
  assert.equal(item.amount_minor, 10000)
  assert.equal(item.destination_amount_minor, 1600000)
  assert.equal(item.note, null)
})

test("buildTransferItem builds a match item and validates matchId", () => {
  const tx = makeTx({ kind: "expense" })
  const target: TransferTarget = { transaction: tx, cardPayment: true }
  const baseDraft = {
    ...initialDraft(target, "UTC", DEFAULT_NUMBER_FORMAT),
    mode: "match" as const,
  }

  assert.throws(
    () =>
      buildTransferItem(
        target,
        baseDraft,
        [],
        ["email-1"],
        "UTC",
        DEFAULT_NUMBER_FORMAT
      ),
    /Select the transfer to match\./
  )

  const item = buildTransferItem(
    target,
    { ...baseDraft, matchId: "tx-match" },
    [],
    ["email-1"],
    "UTC",
    DEFAULT_NUMBER_FORMAT
  )
  assert.deepEqual(item, {
    email_ids: ["email-1"],
    expected_transaction_id: "tx-1",
    card_payment: true,
    action: "match",
    match_transaction_id: "tx-match",
  })
})

test("buildTransferItem validates non-transfer email requirement and distinct accounts", () => {
  const nonTransferTx = makeTx({ kind: "expense" })
  const draft = initialDraft(
    { transaction: nonTransferTx },
    "UTC",
    DEFAULT_NUMBER_FORMAT
  )

  assert.throws(
    () =>
      buildTransferItem(
        { transaction: nonTransferTx },
        draft,
        [],
        undefined,
        "UTC",
        DEFAULT_NUMBER_FORMAT
      ),
    /This transaction has no attached email\./
  )

  const acc = makeAccount({ id: "acc-1" })
  assert.throws(
    () =>
      buildTransferItem(
        {},
        { ...draft, from: "acc-1", to: "acc-1" },
        [acc],
        undefined,
        "UTC",
        DEFAULT_NUMBER_FORMAT
      ),
    /Choose two different accounts\./
  )
})

test("transfer draft respects custom separators and requires positive amounts", () => {
  const accounts = [
    makeAccount({ id: "acc-1", currency: "USD" }),
    makeAccount({ id: "acc-2", currency: "IDR" }),
  ]
  const tx = makeTx({
    amount_minor: 123456,
    destination_amount_minor: 1900000,
    destination_currency: "IDR",
  })
  const draft = initialDraft({ transaction: tx }, "UTC", DOT_COMMA)
  assert.equal(draft.amount, "1.234,56")
  assert.equal(draft.received, "1.900.000")

  const item = buildTransferItem(
    { transaction: tx },
    draft,
    accounts,
    undefined,
    "UTC",
    DOT_COMMA
  )
  assert.equal(item.action, "record")
  if (item.action === "record") {
    assert.equal(item.amount_minor, 123456)
    assert.equal(item.destination_amount_minor, 1900000)
  }

  assert.throws(
    () =>
      buildTransferItem(
        { transaction: tx },
        { ...draft, amount: "0" },
        accounts,
        undefined,
        "UTC",
        DOT_COMMA
      ),
    /greater than zero/
  )
})
