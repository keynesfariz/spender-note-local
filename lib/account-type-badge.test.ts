import assert from "node:assert/strict"
import { test } from "node:test"

import {
  getAccountTypeBadge,
  getAccountTypeBadgeClass,
  getAccountTypeShortLabel,
} from "./account-type-badge"

test("getAccountTypeBadge maps credit_card to credit styling and label", () => {
  assert.deepEqual(getAccountTypeBadge("credit_card"), {
    className: "bg-credit text-credit-foreground",
    label: "Credit",
  })
  assert.equal(
    getAccountTypeBadgeClass("credit_card"),
    "bg-credit text-credit-foreground"
  )
  assert.equal(getAccountTypeShortLabel("credit_card"), "Credit")
})

test("getAccountTypeBadge maps non-credit account types and empty values to wallet styling", () => {
  for (const type of ["bank", "ewallet", "cash", "other", null, undefined]) {
    assert.deepEqual(getAccountTypeBadge(type), {
      className: "bg-wallet text-wallet-foreground",
      label: "Wallet",
    })
    assert.equal(
      getAccountTypeBadgeClass(type),
      "bg-wallet text-wallet-foreground"
    )
    assert.equal(getAccountTypeShortLabel(type), "Wallet")
  }
})
