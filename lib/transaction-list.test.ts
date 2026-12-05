import assert from "node:assert/strict"
import { test } from "node:test"

import {
  buildAccountFilterItems,
  buildCategoryFilterItems,
  buildTagFilterItems,
  resolveRangeSelectionIds,
} from "./transaction-list"

test("buildCategoryFilterItems prepends All categories and preserves missing selected category", () => {
  const categories = [
    {
      name: "Food",
      icon: "utensils",
      is_default: 1,
      sort_order: 1,
    },
    {
      name: "Transport",
      icon: "car",
      is_default: 1,
      sort_order: 2,
    },
  ]

  assert.deepEqual(buildCategoryFilterItems(categories, ""), [
    { value: "", label: "All categories" },
    { value: "Food", label: "Food" },
    { value: "Transport", label: "Transport" },
  ])

  assert.deepEqual(buildCategoryFilterItems(categories, "Legacy"), [
    { value: "", label: "All categories" },
    { value: "Food", label: "Food" },
    { value: "Transport", label: "Transport" },
    { value: "Legacy", label: "Legacy" },
  ])
})

test("buildTagFilterItems prepends All tags and Untagged, and preserves unknown selected tag", () => {
  const tags = [
    { id: "1", name: "work", color: null },
    { id: "2", name: "reimbursable", color: null },
  ]

  assert.deepEqual(buildTagFilterItems(tags, ""), [
    { value: "", label: "All tags" },
    { value: "__untagged__", label: "Untagged" },
    { value: "work", label: "work" },
    { value: "reimbursable", label: "reimbursable" },
  ])

  assert.deepEqual(buildTagFilterItems(tags, "__untagged__"), [
    { value: "", label: "All tags" },
    { value: "__untagged__", label: "Untagged" },
    { value: "work", label: "work" },
    { value: "reimbursable", label: "reimbursable" },
  ])

  assert.deepEqual(buildTagFilterItems(tags, "work"), [
    { value: "", label: "All tags" },
    { value: "__untagged__", label: "Untagged" },
    { value: "work", label: "work" },
    { value: "reimbursable", label: "reimbursable" },
  ])

  assert.deepEqual(buildTagFilterItems(tags, "archived-tag"), [
    { value: "", label: "All tags" },
    { value: "__untagged__", label: "Untagged" },
    { value: "work", label: "work" },
    { value: "reimbursable", label: "reimbursable" },
    { value: "archived-tag", label: "archived-tag" },
  ])

  assert.deepEqual(buildTagFilterItems(undefined, "solo"), [
    { value: "", label: "All tags" },
    { value: "__untagged__", label: "Untagged" },
    { value: "solo", label: "solo" },
  ])
})

test("buildAccountFilterItems includes sentinels and resolves missing account label from transactions", () => {
  const accounts = [
    { id: "acct-1", name: "Checking", type: "bank" },
    { id: "acct-2", name: "Visa", type: "credit_card" },
  ]
  const transactions = [
    { account_id: "acct-archived", account_name: "Old Savings" },
    { account_id: "acct-nameless", account_name: null },
  ]

  assert.deepEqual(buildAccountFilterItems(accounts, "all", transactions), [
    { value: "all", label: "All accounts" },
    { value: "unassigned", label: "Unassigned" },
    { value: "acct-1", label: "Checking" },
    { value: "acct-2", label: "Visa" },
  ])

  assert.deepEqual(
    buildAccountFilterItems(accounts, "unassigned", transactions),
    [
      { value: "all", label: "All accounts" },
      { value: "unassigned", label: "Unassigned" },
      { value: "acct-1", label: "Checking" },
      { value: "acct-2", label: "Visa" },
    ]
  )

  assert.deepEqual(
    buildAccountFilterItems(accounts, "acct-archived", transactions),
    [
      { value: "all", label: "All accounts" },
      { value: "unassigned", label: "Unassigned" },
      { value: "acct-1", label: "Checking" },
      { value: "acct-2", label: "Visa" },
      { value: "acct-archived", label: "Old Savings" },
    ]
  )

  assert.deepEqual(
    buildAccountFilterItems(accounts, "acct-nameless", transactions),
    [
      { value: "all", label: "All accounts" },
      { value: "unassigned", label: "Unassigned" },
      { value: "acct-1", label: "Checking" },
      { value: "acct-2", label: "Visa" },
      { value: "acct-nameless", label: "Account" },
    ]
  )
})

test("resolveRangeSelectionIds selects inclusive range on shift-click in either direction", () => {
  const ids = ["tx-1", "tx-2", "tx-3", "tx-4", "tx-5"]

  assert.deepEqual(resolveRangeSelectionIds(ids, "tx-2", "tx-4", true), [
    "tx-2",
    "tx-3",
    "tx-4",
  ])

  assert.deepEqual(resolveRangeSelectionIds(ids, "tx-4", "tx-2", true), [
    "tx-2",
    "tx-3",
    "tx-4",
  ])

  assert.deepEqual(resolveRangeSelectionIds(ids, "tx-3", "tx-3", true), [
    "tx-3",
  ])
})

test("resolveRangeSelectionIds falls back to single target when shift is off or anchor/target is missing", () => {
  const ids = ["tx-1", "tx-2", "tx-3"]

  assert.deepEqual(resolveRangeSelectionIds(ids, "tx-1", "tx-3", false), [
    "tx-3",
  ])
  assert.deepEqual(resolveRangeSelectionIds(ids, null, "tx-3", true), ["tx-3"])
  assert.deepEqual(resolveRangeSelectionIds(ids, "tx-missing", "tx-3", true), [
    "tx-3",
  ])
  assert.deepEqual(resolveRangeSelectionIds(ids, "tx-1", "tx-missing", true), [
    "tx-missing",
  ])
})
