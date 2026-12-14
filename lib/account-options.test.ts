import assert from "node:assert/strict"
import { test } from "node:test"

import type { AccountOption } from "./api/types.generated"
import {
  buildAccountSelectItems,
  filterAccountsByCurrency,
  groupAccountOptions,
  isProvisionalAccount,
} from "./account-options"

const CONFIRMED_IDR: AccountOption = {
  id: "acc-confirmed-idr",
  name: "BCA Visa",
  type: "credit_card",
  currency: "IDR",
  status: "confirmed",
}
const PROVISIONAL_IDR: AccountOption = {
  id: "acc-provisional-idr",
  name: "BCA 1234",
  type: "credit_card",
  currency: "IDR",
  status: "provisional",
}
const CONFIRMED_USD: AccountOption = {
  id: "acc-confirmed-usd",
  name: "USD Wallet",
  type: "digital_wallet",
  currency: "USD",
  status: "confirmed",
}
const PROVISIONAL_USD: AccountOption = {
  id: "acc-provisional-usd",
  name: "USD Temp",
  type: "digital_wallet",
  currency: "USD",
  status: "provisional",
}

const ACCOUNTS = [
  PROVISIONAL_IDR,
  CONFIRMED_IDR,
  PROVISIONAL_USD,
  CONFIRMED_USD,
]

test("groupAccountOptions puts confirmed first preserving order within each group", () => {
  const grouped = groupAccountOptions(ACCOUNTS)

  assert.deepEqual(
    grouped.confirmed.map((account) => account.id),
    ["acc-confirmed-idr", "acc-confirmed-usd"]
  )
  assert.deepEqual(
    grouped.provisional.map((account) => account.id),
    ["acc-provisional-idr", "acc-provisional-usd"]
  )
})

test("filterAccountsByCurrency filters to the required currency and returns empty on zero matches", () => {
  assert.deepEqual(
    filterAccountsByCurrency(ACCOUNTS, "IDR").map((account) => account.id),
    ["acc-provisional-idr", "acc-confirmed-idr"]
  )
  assert.deepEqual(filterAccountsByCurrency(ACCOUNTS, "EUR"), [])
  assert.deepEqual(
    filterAccountsByCurrency(ACCOUNTS).map((account) => account.id),
    ACCOUNTS.map((account) => account.id)
  )
})

test("buildAccountSelectItems includes sentinels only when requested", () => {
  const withoutSentinels = buildAccountSelectItems({ accounts: ACCOUNTS })
  assert.deepEqual(
    withoutSentinels.map((item) => item.value),
    [
      "acc-confirmed-idr",
      "acc-confirmed-usd",
      "acc-provisional-idr",
      "acc-provisional-usd",
    ]
  )

  const withSentinels = buildAccountSelectItems({
    accounts: ACCOUNTS,
    noChange: { value: "__no_change__", label: "No change" },
    unassigned: { value: "__unassigned__", label: "Unassigned" },
  })
  assert.deepEqual(withSentinels.slice(0, 2), [
    { value: "__no_change__", label: "No change" },
    { value: "__unassigned__", label: "Unassigned" },
  ])
})

test("buildAccountSelectItems filters by required currency", () => {
  const items = buildAccountSelectItems({
    accounts: ACCOUNTS,
    requiredCurrency: "USD",
  })

  assert.deepEqual(
    items.map((item) => item.value),
    ["acc-confirmed-usd", "acc-provisional-usd"]
  )
})

test("buildAccountSelectItems appends a fallback item when value is absent from accounts", () => {
  const items = buildAccountSelectItems({
    accounts: ACCOUNTS,
    value: "acc-stale",
    fallbackLabel: "Missing account",
  })

  assert.deepEqual(items[items.length - 1], {
    value: "acc-stale",
    label: "Missing account",
  })
})

test("buildAccountSelectItems does not append a fallback item for a known or empty value", () => {
  const known = buildAccountSelectItems({
    accounts: ACCOUNTS,
    value: "acc-confirmed-idr",
    fallbackLabel: "Missing account",
  })
  assert.equal(known.length, 4)

  const empty = buildAccountSelectItems({
    accounts: ACCOUNTS,
    value: "",
    fallbackLabel: "Missing account",
  })
  assert.equal(empty.length, 4)
})

test("isProvisionalAccount identifies provisional accounts for the closed trigger", () => {
  assert.equal(isProvisionalAccount(ACCOUNTS, "acc-provisional-idr"), true)
  assert.equal(isProvisionalAccount(ACCOUNTS, "acc-confirmed-idr"), false)
  assert.equal(isProvisionalAccount(ACCOUNTS, "acc-missing"), false)
  assert.equal(isProvisionalAccount(ACCOUNTS, null), false)
  assert.equal(isProvisionalAccount(ACCOUNTS, ""), false)
})
