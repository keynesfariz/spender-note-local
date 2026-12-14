import assert from "node:assert/strict"
import { test } from "node:test"

import type { TransactionListItem } from "@/lib/api/types.generated"
import { UNASSIGNED_ACCOUNT } from "@/lib/transaction-draft"

import {
  resolveDuplicateMergePayload,
  resolveSyncedAccountValue,
} from "./manual-merge-helpers"

function mergeTx(id: string, accountId: string | null): TransactionListItem {
  return {
    id,
    kind: "expense",
    currency: "USD",
    account_id: accountId,
    amount_minor: 1500,
  } as TransactionListItem
}

test("resolveDuplicateMergePayload includes account_id when overridden or cross-account", () => {
  const rows = [mergeTx("tx-keep", "acct-1"), mergeTx("tx-drop", "acct-2")]

  assert.deepEqual(
    resolveDuplicateMergePayload(rows, "tx-keep", UNASSIGNED_ACCOUNT, true),
    {
      keepTransactionId: "tx-keep",
      dropTransactionId: "tx-drop",
      account_id: null,
    }
  )
  assert.deepEqual(
    resolveDuplicateMergePayload(rows, "tx-keep", "acct-3", true),
    {
      keepTransactionId: "tx-keep",
      dropTransactionId: "tx-drop",
      account_id: "acct-3",
    }
  )
  assert.deepEqual(
    resolveDuplicateMergePayload(rows, "tx-keep", "acct-1", false),
    {
      keepTransactionId: "tx-keep",
      dropTransactionId: "tx-drop",
    }
  )
  assert.deepEqual(
    resolveDuplicateMergePayload(rows, "tx-keep", "acct-1", true),
    {
      keepTransactionId: "tx-keep",
      dropTransactionId: "tx-drop",
      account_id: "acct-1",
    }
  )
  assert.deepEqual(
    resolveDuplicateMergePayload(rows, "tx-keep", "acct-1", false),
    {
      keepTransactionId: "tx-keep",
      dropTransactionId: "tx-drop",
    }
  )
})

test("resolveSyncedAccountValue tracks the kept row account", () => {
  assert.equal(resolveSyncedAccountValue(mergeTx("tx-1", "acct-9")), "acct-9")
  assert.equal(
    resolveSyncedAccountValue(mergeTx("tx-1", null)),
    UNASSIGNED_ACCOUNT
  )
  assert.equal(resolveSyncedAccountValue(undefined), UNASSIGNED_ACCOUNT)
})
