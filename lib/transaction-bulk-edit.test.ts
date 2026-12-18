import assert from "node:assert/strict"
import { test } from "node:test"

import type { AccountOption } from "./api/types.generated"
import { formatTxCount } from "./format"
import { UNASSIGNED_ACCOUNT } from "./transaction-draft"
import {
  BULK_EDIT_NO_CHANGE_ACCOUNT,
  BULK_EDIT_NO_CHANGE_CATEGORY,
  buildBulkEditPayload,
  buildBulkEditSummary,
  canSyncBulkEditTags,
  createBulkEditDraftState,
  deriveBulkEditInitialState,
  getBulkEditEligibility,
  hasBulkEditChanges,
  isBulkEditTagsDirty,
  resetBulkEditTags,
  setBulkEditAccount,
  setBulkEditCategory,
  setBulkEditMarkReviewed,
  setBulkEditTags,
  toggleBulkEditSyncTags,
  type BulkEditDraftState,
  type BulkEditEligibility,
  type BulkEditInitialState,
  type BulkEditPayload,
  type BulkEditSelectedRow,
  type BulkEditSummaryLookups,
} from "./transaction-bulk-edit"

const CONFIRMED_IDR: AccountOption = {
  id: "acc-confirmed-idr",
  name: "BCA Visa",
  type: "credit_card",
  currency: "IDR",
  status: "confirmed",
}
const CONFIRMED_USD: AccountOption = {
  id: "acc-confirmed-usd",
  name: "USD Wallet",
  type: "digital_wallet",
  currency: "USD",
  status: "confirmed",
}
const ACCOUNTS = [CONFIRMED_IDR, CONFIRMED_USD]

const row = (
  overrides: Partial<BulkEditSelectedRow> = {}
): BulkEditSelectedRow => ({
  id: "tx-1",
  kind: "expense",
  currency: "USD",
  account_id: "acc-confirmed-usd",
  account_name: "USD Wallet",
  category: "Food",
  reviewed: 0,
  tags: [],
  ...overrides,
})

const tag = (id: string, name: string) => ({ id, name })

const selectedSnapshots = (...ids: string[]) =>
  ids.map((id) => ({ id, updated_at_utc: `updated-at-${id}` }))

const expectedUpdatedAtFor = (...ids: string[]) =>
  Object.fromEntries(ids.map((id) => [id, `updated-at-${id}`]))

test("getBulkEditEligibility blocks transfers and empty selections", () => {
  const empty: BulkEditEligibility = getBulkEditEligibility([], ACCOUNTS)
  assert.equal(empty.canBulkEdit, false)
  assert.equal(empty.blockedByTransfer, false)
  assert.equal(empty.hideUnassigned, false)
  assert.equal(empty.requiredCurrency, null)
  assert.equal(empty.accountLockedReason, null)

  const withTransfer = getBulkEditEligibility(
    [row({ id: "tx-1" }), row({ id: "tx-2", kind: "transfer" })],
    ACCOUNTS
  )
  assert.equal(withTransfer.canBulkEdit, false)
  assert.equal(withTransfer.blockedByTransfer, true)
  assert.equal(
    withTransfer.blockedReason,
    "Bulk edit is unavailable when transfers are selected."
  )
})

test("getBulkEditEligibility hides Unassigned and filters currency for single-currency income", () => {
  const eligibility = getBulkEditEligibility(
    [
      row({ id: "tx-1", kind: "income", currency: "IDR" }),
      row({ id: "tx-2", currency: "USD" }),
    ],
    ACCOUNTS
  )
  assert.equal(eligibility.canBulkEdit, true)
  assert.equal(eligibility.blockedByTransfer, false)
  assert.equal(eligibility.requiredCurrency, "IDR")
  assert.equal(eligibility.hideUnassigned, true)
  assert.equal(eligibility.accountLockedReason, null)
  assert.equal(eligibility.accountDisabled, false)
})

test("getBulkEditEligibility locks Account for mixed income currencies or zero matches", () => {
  const mixed = getBulkEditEligibility(
    [
      row({ id: "tx-1", kind: "income", currency: "IDR" }),
      row({ id: "tx-2", kind: "income", currency: "USD" }),
      row({ id: "tx-3" }),
    ],
    ACCOUNTS
  )
  assert.equal(mixed.canBulkEdit, true)
  assert.equal(mixed.requiredCurrency, null)
  assert.equal(mixed.hideUnassigned, true)
  assert.equal(mixed.accountDisabled, true)
  assert.match(mixed.accountLockedReason ?? "", /mixed currencies/)

  const zeroMatches = getBulkEditEligibility(
    [row({ kind: "income", currency: "EUR" })],
    ACCOUNTS
  )
  assert.equal(zeroMatches.canBulkEdit, true)
  assert.equal(zeroMatches.requiredCurrency, "EUR")
  assert.equal(zeroMatches.hideUnassigned, true)
  assert.equal(zeroMatches.accountDisabled, true)
  assert.match(zeroMatches.accountLockedReason ?? "", /EUR/)

  const expensesOnly = getBulkEditEligibility([row()], ACCOUNTS)
  assert.equal(expensesOnly.canBulkEdit, true)
  assert.equal(expensesOnly.requiredCurrency, null)
  assert.equal(expensesOnly.hideUnassigned, false)
  assert.equal(expensesOnly.accountLockedReason, null)
})

test("deriveBulkEditInitialState labels shared vs Mixed values including shared null account", () => {
  const differing = deriveBulkEditInitialState([
    row({ id: "tx-1", category: "Food" }),
    row({
      id: "tx-2",
      account_id: "acc-confirmed-idr",
      account_name: "BCA Visa",
      category: "Transport",
    }),
  ])
  assert.equal(differing.accountLabel, "No change (Mixed)")
  assert.equal(differing.categoryLabel, "No change (Mixed)")

  const shared = deriveBulkEditInitialState([
    row({ id: "tx-1" }),
    row({ id: "tx-2" }),
  ])
  assert.equal(shared.accountLabel, "No change (USD Wallet)")
  assert.equal(shared.categoryLabel, "No change (Food)")

  const sharedUnassigned = deriveBulkEditInitialState([
    row({ id: "tx-1", account_id: null, account_name: null }),
    row({ id: "tx-2", account_id: null, account_name: null }),
  ])
  assert.equal(sharedUnassigned.accountLabel, "No change (Unassigned)")
})

test("deriveBulkEditInitialState unions tags in first-seen order and dedupes fallback options", () => {
  const initial: BulkEditInitialState = deriveBulkEditInitialState([
    row({
      id: "tx-1",
      tags: [tag("tag-tokyo", "tokyo"), tag("tag-work", "work")],
    }),
    row({
      id: "tx-2",
      tags: [tag("tag-work", "work"), tag("tag-home", "home")],
    }),
  ])
  assert.deepEqual(initial.initialTagIds, ["tag-tokyo", "tag-work", "tag-home"])
  assert.deepEqual(initial.fallbackTagOptions, [
    tag("tag-tokyo", "tokyo"),
    tag("tag-work", "work"),
    tag("tag-home", "home"),
  ])
  assert.equal(initial.hasDifferingTags, true)
  assert.equal(initial.hasUnreviewed, true)

  const reviewedOnly = deriveBulkEditInitialState([row({ reviewed: 1 })])
  assert.equal(reviewedOnly.hasUnreviewed, false)
})

test("deriveBulkEditInitialState hasDifferingTags is false for one row, identical sets, and all empty", () => {
  assert.equal(
    deriveBulkEditInitialState([row({ tags: [tag("tag-a", "a")] })])
      .hasDifferingTags,
    false
  )
  assert.equal(
    deriveBulkEditInitialState([
      row({ id: "tx-1", tags: [tag("tag-a", "a"), tag("tag-b", "b")] }),
      row({ id: "tx-2", tags: [tag("tag-b", "b"), tag("tag-a", "a")] }),
    ]).hasDifferingTags,
    false
  )
  assert.equal(
    deriveBulkEditInitialState([row({ id: "tx-1" }), row({ id: "tx-2" })])
      .hasDifferingTags,
    false
  )
  assert.equal(
    deriveBulkEditInitialState([
      row({ id: "tx-1", tags: [tag("tag-a", "a")] }),
      row({ id: "tx-2" }),
    ]).hasDifferingTags,
    true
  )
})

test("category-only change omits tag_ids and account_id despite non-empty initial union", () => {
  const selected = [
    row({ id: "tx-1", tags: [tag("tag-tokyo", "tokyo")] }),
    row({ id: "tx-2", tags: [tag("tag-work", "work")] }),
  ]
  const draft = setBulkEditCategory(
    createBulkEditDraftState(selected),
    "Transport"
  )
  assert.equal(draft.categoryValue, "Transport")
  assert.equal(isBulkEditTagsDirty(draft), false)
  assert.equal(hasBulkEditChanges(draft), true)
  const payload: BulkEditPayload | null = buildBulkEditPayload(
    draft,
    selectedSnapshots("tx-1", "tx-2")
  )
  assert.deepEqual(payload, {
    transactionIds: ["tx-1", "tx-2"],
    expectedUpdatedAt: expectedUpdatedAtFor("tx-1", "tx-2"),
    category: "Transport",
  })
})

test("syncTags payload emits the union without badge edits", () => {
  const selected = [
    row({ id: "tx-1", tags: [tag("tag-tokyo", "tokyo")] }),
    row({ id: "tx-2" }),
  ]
  const initial = deriveBulkEditInitialState(selected)
  assert.equal(initial.hasDifferingTags, true)

  const untouched = createBulkEditDraftState(selected)
  assert.equal(canSyncBulkEditTags(untouched, initial.hasDifferingTags), true)
  assert.equal(
    buildBulkEditPayload(untouched, selectedSnapshots("tx-1", "tx-2")),
    null
  )

  const synced = toggleBulkEditSyncTags(untouched)
  assert.equal(synced.syncTags, true)
  assert.equal(synced.tagsEdited, false)
  assert.equal(isBulkEditTagsDirty(synced), true)
  assert.deepEqual(
    buildBulkEditPayload(synced, selectedSnapshots("tx-1", "tx-2")),
    {
      transactionIds: ["tx-1", "tx-2"],
      expectedUpdatedAt: expectedUpdatedAtFor("tx-1", "tx-2"),
      tag_ids: ["tag-tokyo"],
    }
  )
  assert.deepEqual(buildBulkEditSummary(synced, 2, {}), [
    "Tags → replace across 2 transactions (1 tag)",
  ])

  const unsynced = toggleBulkEditSyncTags(synced)
  assert.equal(
    buildBulkEditPayload(unsynced, selectedSnapshots("tx-1", "tx-2")),
    null
  )
})

test("badge edits set tagsEdited and hide the sync toggle; reset restores the initial union", () => {
  const selected = [
    row({ id: "tx-1", tags: [tag("tag-tokyo", "tokyo")] }),
    row({ id: "tx-2", tags: [tag("tag-work", "work")] }),
  ]
  const { hasDifferingTags } = deriveBulkEditInitialState(selected)
  const edited = setBulkEditTags(createBulkEditDraftState(selected), [
    "tag-tokyo",
  ])
  assert.equal(edited.tagsEdited, true)
  assert.equal(canSyncBulkEditTags(edited, hasDifferingTags), false)
  assert.deepEqual(
    buildBulkEditPayload(edited, selectedSnapshots("tx-1", "tx-2")),
    {
      transactionIds: ["tx-1", "tx-2"],
      expectedUpdatedAt: expectedUpdatedAtFor("tx-1", "tx-2"),
      tag_ids: ["tag-tokyo"],
    }
  )

  const syncedThenReset = resetBulkEditTags(
    toggleBulkEditSyncTags(
      setBulkEditTags(createBulkEditDraftState(selected), [])
    ),
    deriveBulkEditInitialState(selected).initialTagIds
  )
  assert.deepEqual(syncedThenReset.selectedTagIds, ["tag-tokyo", "tag-work"])
  assert.equal(syncedThenReset.tagsEdited, false)
  assert.equal(syncedThenReset.syncTags, false)
  assert.equal(
    buildBulkEditPayload(syncedThenReset, selectedSnapshots("tx-1", "tx-2")),
    null
  )
})

test("clearing tags emits tag_ids: [] and the clear-all summary line", () => {
  const selected = [row({ tags: [tag("tag-tokyo", "tokyo")] })]
  const cleared = setBulkEditTags(createBulkEditDraftState(selected), [])
  assert.deepEqual(buildBulkEditPayload(cleared, selectedSnapshots("tx-1")), {
    transactionIds: ["tx-1"],
    expectedUpdatedAt: expectedUpdatedAtFor("tx-1"),
    tag_ids: [],
  })
  assert.deepEqual(buildBulkEditSummary(cleared, 1, {}), [
    "Tags → clear all tags",
  ])
})

test("Unassigned account for expenses emits account_id: null; re-picking No change clears dirtiness", () => {
  const base: BulkEditDraftState = createBulkEditDraftState([row()])
  assert.equal(base.accountValue, BULK_EDIT_NO_CHANGE_ACCOUNT)
  assert.equal(hasBulkEditChanges(base), false)

  const unassigned = setBulkEditAccount(base, UNASSIGNED_ACCOUNT)
  assert.equal(hasBulkEditChanges(unassigned), true)
  assert.deepEqual(
    buildBulkEditPayload(unassigned, selectedSnapshots("tx-1")),
    {
      transactionIds: ["tx-1"],
      expectedUpdatedAt: expectedUpdatedAtFor("tx-1"),
      account_id: null,
    }
  )
  assert.deepEqual(buildBulkEditSummary(unassigned, 1, {}), [
    "Account → Unassigned",
  ])

  const repicked = setBulkEditAccount(unassigned, BULK_EDIT_NO_CHANGE_ACCOUNT)
  assert.equal(hasBulkEditChanges(repicked), false)
  assert.equal(buildBulkEditPayload(repicked, selectedSnapshots("tx-1")), null)

  const picked = setBulkEditAccount(base, "acc-confirmed-idr")
  assert.deepEqual(buildBulkEditPayload(picked, selectedSnapshots("tx-1")), {
    transactionIds: ["tx-1"],
    expectedUpdatedAt: expectedUpdatedAtFor("tx-1"),
    account_id: "acc-confirmed-idr",
  })
  const lookups: BulkEditSummaryLookups = { accountName: "BCA Visa" }
  assert.deepEqual(buildBulkEditSummary(picked, 2, lookups), [
    "Account → BCA Visa",
  ])
})

test("re-picking No change category clears category dirtiness", () => {
  const base = createBulkEditDraftState([row()])
  assert.equal(base.categoryValue, BULK_EDIT_NO_CHANGE_CATEGORY)
  const changed = setBulkEditCategory(base, "Transport")
  assert.deepEqual(
    buildBulkEditSummary(changed, 2, { categoryLabel: "Transport" }),
    ["Category → Transport"]
  )
  const reverted = setBulkEditCategory(changed, BULK_EDIT_NO_CHANGE_CATEGORY)
  assert.equal(hasBulkEditChanges(reverted), false)
  assert.equal(buildBulkEditPayload(reverted, selectedSnapshots("tx-1")), null)
})

test("mark-reviewed-only payload still carries expectedUpdatedAt and no field keys", () => {
  const base = createBulkEditDraftState([row()])
  assert.equal(hasBulkEditChanges(base), false)
  const marked = setBulkEditMarkReviewed(base, true)
  assert.equal(hasBulkEditChanges(marked), true)
  assert.deepEqual(buildBulkEditPayload(marked, selectedSnapshots("tx-1")), {
    transactionIds: ["tx-1"],
    expectedUpdatedAt: expectedUpdatedAtFor("tx-1"),
    markReviewed: true,
  })
  assert.deepEqual(buildBulkEditSummary(marked, 2, {}), [
    "Mark 2 transactions as reviewed",
  ])
  const unmarked = setBulkEditMarkReviewed(marked, false)
  assert.equal(buildBulkEditPayload(unmarked, selectedSnapshots("tx-1")), null)
})

test("formatTxCount singularizes and pluralizes", () => {
  assert.equal(formatTxCount(1), "1 transaction")
  assert.equal(formatTxCount(2), "2 transactions")
  assert.equal(formatTxCount(25), "25 transactions")
})

test("transitions are pure and do not mutate the previous draft", () => {
  const base = createBulkEditDraftState([row({ tags: [tag("tag-a", "a")] })])
  const next = setBulkEditTags(base, [])
  assert.deepEqual(base.selectedTagIds, ["tag-a"])
  assert.deepEqual(next.selectedTagIds, [])
  assert.notEqual(next, base)
})
