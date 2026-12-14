import assert from "node:assert/strict"
import { test } from "node:test"

import type {
  TagSummary,
  TransactionTagItem,
} from "@/lib/api/types.generated"
import {
  createBulkEditDraftState,
  setBulkEditMarkReviewed,
  type BulkEditSelectedRow,
} from "@/lib/transaction-bulk-edit"

import {
  canApplyBulkEdit,
  mergeTagOptions,
  resolveNextTagIds,
} from "./bulk-edit-dialog-helpers"

function tagSummary(
  id: string,
  name: string,
  transactionCount: number,
  createdAtUtc: string
): TagSummary {
  return {
    id,
    name,
    transaction_count: transactionCount,
    created_at_utc: createdAtUtc,
  }
}

function fallbackTag(id: string, name: string): TransactionTagItem {
  return { id, name }
}

function selectedRow(): BulkEditSelectedRow {
  return {
    id: "tx-1",
    kind: "expense",
    currency: "USD",
    account_id: "acct-1",
    account_name: "Checking",
    category: "Food",
    reviewed: 0,
    tags: [fallbackTag("tag-1", "Groceries")],
  }
}

test("mergeTagOptions keeps fallback tags when query tags are undefined", () => {
  const fallback = [
    fallbackTag("tag-1", "Groceries"),
    fallbackTag("tag-2", "Travel"),
  ]

  assert.deepEqual(mergeTagOptions(undefined, fallback), [
    tagSummary("tag-1", "Groceries", 0, ""),
    tagSummary("tag-2", "Travel", 0, ""),
  ])
})

test("mergeTagOptions lets query tags override fallback entries with the same id", () => {
  const fallback = [
    fallbackTag("tag-1", "Old name"),
    fallbackTag("tag-2", "Travel"),
  ]
  const queryTags = [
    tagSummary("tag-1", "Groceries", 7, "2026-01-02T00:00:00Z"),
  ]

  assert.deepEqual(mergeTagOptions(queryTags, fallback), [
    tagSummary("tag-1", "Groceries", 7, "2026-01-02T00:00:00Z"),
    tagSummary("tag-2", "Travel", 0, ""),
  ])
})

test("mergeTagOptions keeps query-only tags and dedupes by id", () => {
  const fallback = [fallbackTag("tag-1", "Groceries")]
  const queryTags = [
    tagSummary("tag-2", "Travel", 3, "2026-01-02T00:00:00Z"),
    tagSummary("tag-2", "Travel updated", 4, "2026-01-03T00:00:00Z"),
    tagSummary("tag-3", "Work", 1, "2026-01-04T00:00:00Z"),
  ]

  assert.deepEqual(mergeTagOptions(queryTags, fallback), [
    tagSummary("tag-1", "Groceries", 0, ""),
    tagSummary("tag-2", "Travel updated", 4, "2026-01-03T00:00:00Z"),
    tagSummary("tag-3", "Work", 1, "2026-01-04T00:00:00Z"),
  ])
})

test("resolveNextTagIds passes an array action through unchanged", () => {
  assert.deepEqual(resolveNextTagIds(["tag-1"], ["tag-2", "tag-3"]), [
    "tag-2",
    "tag-3",
  ])
  assert.deepEqual(resolveNextTagIds(["tag-1"], []), [])
})

test("resolveNextTagIds invokes a function action with current ids", () => {
  const current = ["tag-1", "tag-2"]

  const result = resolveNextTagIds(current, (ids) => {
    assert.deepEqual(ids, ["tag-1", "tag-2"])
    return [...ids, "tag-3"]
  })

  assert.deepEqual(result, ["tag-1", "tag-2", "tag-3"])
})

test("resolveNextTagIds hands the function a copy of the current ids", () => {
  const current = ["tag-1"]

  const result = resolveNextTagIds(current, (ids) => {
    ids.push("tag-2")
    return ids
  })

  assert.deepEqual(result, ["tag-1", "tag-2"])
  assert.deepEqual(current, ["tag-1"])
})

test("canApplyBulkEdit is true only with changes and no pending flags", () => {
  const draft = createBulkEditDraftState([selectedRow()])
  const changed = setBulkEditMarkReviewed(draft, true)

  assert.equal(canApplyBulkEdit(changed, false, false), true)
})

test("canApplyBulkEdit is false when there are no changes", () => {
  const draft = createBulkEditDraftState([selectedRow()])

  assert.equal(canApplyBulkEdit(draft, false, false), false)
})

test("canApplyBulkEdit is false while a tag create or save is pending", () => {
  const draft = createBulkEditDraftState([selectedRow()])
  const changed = setBulkEditMarkReviewed(draft, true)

  assert.equal(canApplyBulkEdit(changed, true, false), false)
  assert.equal(canApplyBulkEdit(changed, false, true), false)
  assert.equal(canApplyBulkEdit(changed, true, true), false)
})
