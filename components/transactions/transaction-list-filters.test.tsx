import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { Window } from "happy-dom"

import type { TransactionSort } from "@/lib/api/transactions"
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
  const window = new Window()
  const { document } = window
  const previous = Object.getOwnPropertyDescriptors(globalThis)
  const globals = {
    window,
    document,
    HTMLElement: window.HTMLElement,
    Node: window.Node,
    Element: window.Element,
    Event: window.Event,
    MouseEvent: window.MouseEvent,
    KeyboardEvent: window.KeyboardEvent,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: (cb: FrameRequestCallback) =>
      setTimeout(() => cb(0), 0),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  }
  const cleanups: (() => void)[] = []
  t.after(async () => {
    try {
      for (const fn of cleanups) fn()
      await window.happyDOM.close()
    } finally {
      for (const name of Object.keys(globals)) {
        if (previous[name])
          Object.defineProperty(globalThis, name, previous[name])
        else Reflect.deleteProperty(globalThis, name)
      }
    }
  })
  Object.assign(globalThis, globals)

  const { createRoot } = await import("react-dom/client")
  const { flushSync } = await import("react-dom")
  const { TransactionListFilters: Filters } =
    await import("./transaction-list-filters")

  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container as unknown as Element)
  cleanups.push(() => {
    flushSync(() => {
      root.unmount()
    })
  })
  flushSync(() => {
    root.render(<Filters {...props} />)
  })
  return { container, document, flushSync }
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

test("Reset button appears when only type is active and fires onResetFilters", async (t) => {
  let resetCalls = 0
  const { container } = await renderFilters(
    t,
    makeProps({
      values: { type: "expense" },
      actions: {
        onResetFilters: () => {
          resetCalls += 1
        },
      },
    })
  )
  const resetBtn = Array.from(container.querySelectorAll("button")).find((b) =>
    b.textContent?.includes("Reset")
  )
  assert.ok(resetBtn, "Reset button should appear when type filter is active")
  resetBtn.click()
  assert.equal(resetCalls, 1)
})

test("Reset button appears when only sort is non-default", async (t) => {
  const { container } = await renderFilters(
    t,
    makeProps({ values: { sort: "oldest" } })
  )
  const resetBtn = Array.from(container.querySelectorAll("button")).find((b) =>
    b.textContent?.includes("Reset")
  )
  assert.ok(resetBtn, "Reset button should appear when sort is non-default")
})

test("Selecting Type and Sort options invokes callbacks with normalized values", async (t) => {
  const typeCalls: ("expense" | "income" | "transfer" | null)[] = []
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
