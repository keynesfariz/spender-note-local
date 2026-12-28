import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"

import type { TransactionKind, TransactionSort } from "@/lib/api/transactions"
import { renderInDom } from "./dom-test-utils"
import type { TransactionListFilters } from "./transaction-list-filters"

type FilterProps = Parameters<typeof TransactionListFilters>[0]

function makeProps(
  overrides: {
    values?: Partial<FilterProps["values"]>
    actions?: Partial<FilterProps["actions"]>
  } = {}
): FilterProps {
  return {
    values: {
      search: "",
      searchResetKey: 0,
      category: "",
      tag: "",
      accountId: "all",
      source: "all",
      type: null,
      sort: "newest" as TransactionSort,
      unreviewedOnly: false,
      ...overrides.values,
    },
    options: {
      categoryFilterItems: [
        { value: "", label: "All categories" },
        { value: "Food", label: "Food" },
      ],
      tagFilterItems: [{ value: "", label: "All tags" }],
      accountFilterItems: [{ value: "all", label: "All accounts" }],
      categoryIconMap: new Map(),
    },
    actions: {
      onSearchChange: () => {},
      onCategoryChange: () => {},
      onTagChange: () => {},
      onAccountIdChange: () => {},
      onSourceChange: () => {},
      onTypeChange: () => {},
      onSortChange: () => {},
      onResetFilters: () => {},
      ...overrides.actions,
    },
  }
}

async function renderFilters(t: TestContext, props: FilterProps) {
  return renderInDom(t, async () => {
    const { TransactionListFilters: Filters } =
      await import("./transaction-list-filters")
    return <Filters {...props} />
  })
}

test("Type and Sort selects display human-readable labels when closed", async (t) => {
  const { container } = await renderFilters(
    t,
    makeProps({ values: { type: "income", sort: "amount_desc" } })
  )

  const typeValue = container.querySelector(
    '[aria-label="Filter by type"] [data-slot="select-value"]'
  )
  const sortValue = container.querySelector(
    '[aria-label="Sort transactions"] [data-slot="select-value"]'
  )
  assert.equal(typeValue?.textContent?.trim(), "Income")
  assert.equal(sortValue?.textContent?.trim(), "Largest amount")
})

test("Default Type and Sort labels render and Reset button hides when nothing is active", async (t) => {
  const { container } = await renderFilters(t, makeProps())

  const typeValue = container.querySelector(
    '[aria-label="Filter by type"] [data-slot="select-value"]'
  )
  const sortValue = container.querySelector(
    '[aria-label="Sort transactions"] [data-slot="select-value"]'
  )
  assert.equal(typeValue?.textContent?.trim(), "All types")
  assert.equal(sortValue?.textContent?.trim(), "Newest first")
  const resetBtn = Array.from(container.querySelectorAll("button")).find((b) =>
    b.textContent?.includes("Reset")
  )
  assert.equal(resetBtn, undefined)
})

for (const tc of [
  { name: "only type is active", values: { type: "expense" as const } },
  { name: "only sort is non-default", values: { sort: "oldest" as const } },
]) {
  test(`Reset button appears when ${tc.name} and fires onResetFilters`, async (t) => {
    let resetCalls = 0
    const { container } = await renderFilters(
      t,
      makeProps({
        values: tc.values,
        actions: {
          onResetFilters: () => {
            resetCalls += 1
          },
        },
      })
    )
    const resetBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.includes("Reset")
    )
    assert.ok(resetBtn, `Reset button should appear when ${tc.name}`)
    resetBtn.click()
    assert.equal(resetCalls, 1)
  })
}

test("Selecting Type and Sort options invokes callbacks with normalized values", async (t) => {
  const typeCalls: (TransactionKind | null)[] = []
  const sortCalls: TransactionSort[] = []
  const { container, document, flushSync } = await renderFilters(
    t,
    makeProps({
      values: { type: "income", sort: "newest" },
      actions: {
        onTypeChange: (value) => typeCalls.push(value),
        onSortChange: (value) => sortCalls.push(value),
      },
    })
  )

  const typeTrigger = container.querySelector('[aria-label="Filter by type"]')
  assert.ok(typeTrigger)
  flushSync(() => {
    ;(typeTrigger as unknown as { click: () => void }).click()
  })
  const allTypesOption = Array.from(
    document.querySelectorAll('[role="option"]')
  ).find((el) => el.textContent?.trim() === "All types")
  assert.ok(allTypesOption, "All types option should render in listbox")
  flushSync(() => {
    ;(allTypesOption as unknown as { click: () => void }).click()
  })
  assert.deepEqual(typeCalls, [null])

  const sortTrigger = container.querySelector(
    '[aria-label="Sort transactions"]'
  )
  assert.ok(sortTrigger)
  flushSync(() => {
    ;(sortTrigger as unknown as { click: () => void }).click()
  })
  const largestOption = Array.from(
    document.querySelectorAll('[role="option"]')
  ).find((el) => el.textContent?.trim() === "Largest amount")
  assert.ok(largestOption, "Largest amount option should render in listbox")
  flushSync(() => {
    ;(largestOption as unknown as { click: () => void }).click()
  })
  assert.deepEqual(sortCalls, ["amount_desc"])
})
