import assert from "node:assert/strict"
import { test } from "node:test"

import {
  applyScopedSelection,
  buildBulkCategoryReplacementOptions,
  computeVisibleSelectionState,
  filterTaxonomyItems,
  formatBulkSelectionLabel,
  getVisibleSelectableIds,
  pruneSelectedIds,
  pruneSelectionState,
  resolveBulkReplacementValue,
  resolveTaxonomySectionState,
  resolveTaxonomyTabChange,
  selectIdsForTab,
  shouldCloseBulkDialog,
  toggleSelectedIds,
} from "./taxonomy-list"

const items = [
  { id: "other", name: "Other", transaction_count: 3 },
  { id: "coffee", name: "Coffee", transaction_count: 2 },
  { id: "snacks", name: "Snacks", transaction_count: 0 },
  { id: "food", name: "Food", transaction_count: 5 },
]

test("filterTaxonomyItems matches trimmed case-insensitive query and preserves order", () => {
  assert.deepEqual(
    filterTaxonomyItems(items, "  COF ", "all").map((item) => item.id),
    ["coffee"]
  )
  assert.deepEqual(
    filterTaxonomyItems(items, "o", "all").map((item) => item.id),
    ["other", "coffee", "food"]
  )
  assert.deepEqual(filterTaxonomyItems(items, "   ", "all"), items)
})

test("filterTaxonomyItems filters by usage and filters Other normally", () => {
  assert.deepEqual(
    filterTaxonomyItems(items, "", "used").map((item) => item.id),
    ["other", "coffee", "food"]
  )
  assert.deepEqual(
    filterTaxonomyItems(items, "", "unused").map((item) => item.id),
    ["snacks"]
  )
  assert.deepEqual(filterTaxonomyItems(items, "other", "unused"), [])
  assert.deepEqual(
    filterTaxonomyItems(items, "other", "used").map((item) => item.id),
    ["other"]
  )
})

test("computeVisibleSelectionState is false/false when no visible selectable ids", () => {
  assert.deepEqual(computeVisibleSelectionState([], []), {
    hiddenSelectedCount: 0,
    allVisibleSelected: false,
    someVisibleSelected: false,
  })
  assert.deepEqual(
    computeVisibleSelectionState([{ id: "hidden" }], []),
    {
      hiddenSelectedCount: 1,
      allVisibleSelected: false,
      someVisibleSelected: false,
    }
  )
})

test("computeVisibleSelectionState derives counts strictly from visible selections", () => {
  assert.deepEqual(
    computeVisibleSelectionState(
      [{ id: "hidden" }],
      ["coffee", "food"]
    ),
    {
      hiddenSelectedCount: 1,
      allVisibleSelected: false,
      someVisibleSelected: false,
    }
  )
  assert.deepEqual(
    computeVisibleSelectionState(
      [{ id: "coffee" }, { id: "hidden" }],
      ["coffee", "food"]
    ),
    {
      hiddenSelectedCount: 1,
      allVisibleSelected: false,
      someVisibleSelected: true,
    }
  )
  assert.deepEqual(
    computeVisibleSelectionState(
      [{ id: "coffee" }, { id: "food" }],
      ["coffee", "food"]
    ),
    {
      hiddenSelectedCount: 0,
      allVisibleSelected: true,
      someVisibleSelected: false,
    }
  )
})

test("toggleSelectedIds adds without duplicates and removes targets", () => {
  assert.deepEqual(toggleSelectedIds(["a"], ["b", "a", "c"], true), [
    "a",
    "b",
    "c",
  ])
  assert.deepEqual(toggleSelectedIds(["a", "b", "c"], ["b"], false), [
    "a",
    "c",
  ])
  assert.deepEqual(
    toggleSelectedIds(["hidden"], ["coffee", "food"], true),
    ["hidden", "coffee", "food"]
  )
  assert.deepEqual(
    toggleSelectedIds(["hidden", "coffee", "food"], ["coffee", "food"], false),
    ["hidden"]
  )
})

test("pruneSelectedIds removes only the given id", () => {
  assert.deepEqual(pruneSelectedIds(["a", "b", "c"], "b"), ["a", "c"])
  assert.deepEqual(pruneSelectedIds(["a"], "missing"), ["a"])
})

test("buildBulkCategoryReplacementOptions excludes selected and guarantees Other", () => {
  const categories = [
    { id: "other", name: "Other" },
    { id: "coffee", name: "Coffee" },
    { id: "food", name: "Food" },
  ]
  assert.deepEqual(buildBulkCategoryReplacementOptions(categories, ["coffee"]), [
    { value: "Other", label: "Other" },
    { value: "Food", label: "Food" },
  ])
  assert.deepEqual(
    buildBulkCategoryReplacementOptions(categories, ["coffee", "food"]),
    [{ value: "Other", label: "Other" }]
  )
  assert.deepEqual(
    buildBulkCategoryReplacementOptions(
      [{ id: "food", name: "Food" }],
      ["food"]
    ),
    [{ value: "Other", label: "Other" }]
  )
})

test("selectIdsForTab scopes ids to the active tab", () => {
  const selection = { tab: "tags" as const, ids: ["t1"] }
  assert.deepEqual(selectIdsForTab(selection, "tags"), ["t1"])
  assert.deepEqual(selectIdsForTab(selection, "categories"), [])
})

test("applyScopedSelection applies functional and value updates scoped to the tab", () => {
  const previous = { tab: "categories" as const, ids: ["c1"] }
  assert.deepEqual(
    applyScopedSelection(previous, "categories", (ids) => [...ids, "c2"]),
    { tab: "categories", ids: ["c1", "c2"] }
  )
  assert.deepEqual(applyScopedSelection(previous, "tags", (ids) => [...ids, "t1"]), {
    tab: "tags",
    ids: ["t1"],
  })
  assert.deepEqual(applyScopedSelection(previous, "tags", ["t9"]), {
    tab: "tags",
    ids: ["t9"],
  })
})

test("pruneSelectionState removes only the deleted id and no-ops on tab mismatch", () => {
  const previous = { tab: "categories" as const, ids: ["c1", "c2"] }
  assert.deepEqual(pruneSelectionState(previous, "categories", "c1"), {
    tab: "categories",
    ids: ["c2"],
  })
  assert.equal(pruneSelectionState(previous, "tags", "c1"), previous)
  assert.equal(pruneSelectionState(previous, "categories", "missing"), previous)
})

test("resolveTaxonomyTabChange resets filters on switch and no-ops otherwise", () => {
  assert.deepEqual(resolveTaxonomyTabChange("categories", "tags"), {
    tab: "tags",
    q: "",
    usage: "all",
  })
  assert.equal(resolveTaxonomyTabChange("tags", "tags"), null)
  assert.equal(resolveTaxonomyTabChange("tags", "bogus"), null)
})

test("resolveTaxonomySectionState precedence is error, loading, empty, filtered-empty, ready", () => {
  const err = new Error("boom")
  assert.deepEqual(resolveTaxonomySectionState(true, true, err, false, 0), {
    status: "error",
    error: err,
  })
  assert.deepEqual(resolveTaxonomySectionState(true, false, null, false, 0), {
    status: "loading",
  })
  assert.deepEqual(resolveTaxonomySectionState(false, false, null, false, 0), {
    status: "empty",
  })
  assert.deepEqual(resolveTaxonomySectionState(false, false, null, true, 0), {
    status: "filtered-empty",
  })
  assert.deepEqual(resolveTaxonomySectionState(false, false, null, true, 2), {
    status: "ready",
  })
})

test("getVisibleSelectableIds applies the selectable predicate", () => {
  const cats = [
    { id: "other", name: "Other", transaction_count: 1, is_system: 1 },
    { id: "coffee", name: "Coffee", transaction_count: 1, is_system: 0 },
  ]
  assert.deepEqual(
    getVisibleSelectableIds(cats, (cat) => cat.is_system !== 1),
    ["coffee"]
  )
  assert.deepEqual(
    getVisibleSelectableIds(cats, () => true),
    ["other", "coffee"]
  )
})

test("formatBulkSelectionLabel renders hidden counts", () => {
  assert.equal(formatBulkSelectionLabel(2, 0), "2 selected")
  assert.equal(formatBulkSelectionLabel(3, 1), "3 selected (1 hidden)")
})

test("shouldCloseBulkDialog closes only when empty, settled, and error-free", () => {
  assert.equal(
    shouldCloseBulkDialog({ itemCount: 0, isPending: false, hasError: false }),
    true
  )
  assert.equal(
    shouldCloseBulkDialog({ itemCount: 0, isPending: true, hasError: false }),
    false
  )
  assert.equal(
    shouldCloseBulkDialog({ itemCount: 0, isPending: false, hasError: true }),
    false
  )
  assert.equal(
    shouldCloseBulkDialog({ itemCount: 1, isPending: false, hasError: false }),
    false
  )
})

test("resolveBulkReplacementValue falls back to Other when current is absent", () => {
  const options = [
    { value: "Other", label: "Other" },
    { value: "Food", label: "Food" },
  ]
  assert.equal(resolveBulkReplacementValue("Food", options), "Food")
  assert.equal(resolveBulkReplacementValue("Coffee", options), "Other")
  assert.equal(resolveBulkReplacementValue("", options), "Other")
})
