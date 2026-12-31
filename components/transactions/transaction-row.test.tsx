import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"

import type { TransactionListItem } from "@/lib/api/types.generated"
import { DEFAULT_NUMBER_FORMAT } from "@/lib/number-format"
import { renderInDom } from "./dom-test-utils"

function makeTx(
  overrides: Partial<TransactionListItem> = {}
): TransactionListItem {
  return {
    id: "tx-1",
    source_type: "manual",
    kind: "expense",
    account_id: "acct-1",
    account_name: "BCA Visa",
    destination_account_id: null,
    destination_account_name: null,
    destination_amount_minor: null,
    destination_currency: null,
    source_posted_at_utc: null,
    destination_posted_at_utc: null,
    payment_method_raw: null,
    amount_minor: 4500,
    currency: "USD",
    occurred_at_utc: "2026-12-22T09:15:00Z",
    remark: "Kopi Kenangan",
    remark_user_edited: false,
    category: "Food & Drink",
    tags: [],
    manual_override: 0,
    reviewed: 1,
    note: null,
    created_at_utc: "2026-12-22T09:15:00Z",
    updated_at_utc: "2026-12-22T09:15:00Z",
    sourceCount: 1,
    sourceRoles: ["receipt"],
    isForeignCurrency: false,
    ...overrides,
  }
}

type TestButton = {
  click: () => void
  focus: () => void
  blur: () => void
  dispatchEvent: (event: unknown) => boolean
  getAttribute: (name: string) => string | null
  contains: (node: unknown) => boolean
  tagName: string
  type: string
}

type RowHandlers = {
  onToggleRow?: (id: string, checked: boolean, shiftKey?: boolean) => void
  onSelectTransaction?: (id: string) => void
  onMarkReviewed?: (ids: string[]) => void
  onOpenTransactionNote?: (id: string) => void
}

async function renderRow(
  t: TestContext,
  tx: TransactionListItem,
  handlers: RowHandlers = {}
) {
  return renderInDom(
    t,
    async () => {
      const { TooltipProvider } = await import("@/components/ui/tooltip")
      const { TransactionRow } = await import("./transaction-row")
      return (
        <TooltipProvider delay={0}>
          <TransactionRow
            tx={tx}
            accountType="wallet"
            categoryIcon={undefined}
            timezone="UTC"
            isSelected={false}
            separated={false}
            actionsDisabled={false}
            numberFormat={DEFAULT_NUMBER_FORMAT}
            onToggleRow={handlers.onToggleRow ?? (() => {})}
            onSelectTransaction={handlers.onSelectTransaction ?? (() => {})}
            onMarkReviewed={handlers.onMarkReviewed ?? (() => {})}
            onOpenTransactionNote={handlers.onOpenTransactionNote ?? (() => {})}
          />
        </TooltipProvider>
      )
    },
    { containerTag: "ul" }
  )
}

async function waitFor(assertion: () => void, attempts = 20) {
  let lastError: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      assertion()
      return
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
  }
  throw lastError
}

const ROW_CASES = [
  {
    name: "expense",
    tx: makeTx({ kind: "expense", amount_minor: 4500, currency: "USD" }),
    expectedSignedAmount: "\u2212$45.00",
    expectedAmountClass: "text-expense",
    expectedKindIconClass: "lucide-arrow-up-right",
    removedBadgeLabel: "Expense",
    expectedCheckboxLabel: "Select expense Kopi Kenangan ($45.00)",
    expectedInspectLabel: "Inspect expense Kopi Kenangan ($45.00)",
  },
  {
    name: "income",
    tx: makeTx({
      kind: "income",
      remark: "Monthly Salary",
      amount_minor: 150000,
      currency: "USD",
    }),
    expectedSignedAmount: "+$1,500.00",
    expectedAmountClass: "text-income",
    expectedKindIconClass: "lucide-arrow-down-left",
    removedBadgeLabel: "Income",
    expectedCheckboxLabel: "Select income Monthly Salary ($1,500.00)",
    expectedInspectLabel: "Inspect income Monthly Salary ($1,500.00)",
  },
  {
    name: "cross-currency transfer",
    tx: makeTx({
      kind: "transfer",
      remark: "FX Transfer",
      account_name: "BCA",
      destination_account_name: "Wise USD",
      amount_minor: 500000,
      currency: "IDR",
      destination_amount_minor: 3200,
      destination_currency: "USD",
    }),
    expectedSignedAmount: "IDR\u00a0500,000 → $32.00",
    expectedAmountClass: "text-muted-foreground",
    expectedKindIconClass: "lucide-arrow-left-right",
    removedBadgeLabel: "Transfer",
    expectedCheckboxLabel:
      "Select transfer FX Transfer (IDR\u00a0500,000 → $32.00)",
    expectedInspectLabel:
      "Inspect transfer FX Transfer (IDR\u00a0500,000 → $32.00)",
  },
] as const

for (const tc of ROW_CASES) {
  test(`TransactionRow renders signed amount, icon, no kind badge, and unsigned aria labels for ${tc.name}`, async (t) => {
    const { container } = await renderRow(t, tc.tx)

    const inspectBtn = container.querySelector(
      `button[aria-label="${tc.expectedInspectLabel}"]`
    )
    assert.ok(inspectBtn, "Inspect button should carry unsigned aria-label")
    const amountEl = Array.from(container.querySelectorAll("span")).find(
      (el) => el.textContent?.trim() === tc.expectedSignedAmount
    )
    assert.ok(
      amountEl,
      `Expected row amount to be exactly ${tc.expectedSignedAmount}`
    )
    assert.ok(
      amountEl.classList.contains(tc.expectedAmountClass),
      `Expected row amount to use ${tc.expectedAmountClass}`
    )
    assert.ok(
      container.querySelector(`svg.${tc.expectedKindIconClass}`),
      `Expected ${tc.expectedKindIconClass} kind icon to render`
    )

    const badges = Array.from(
      container.querySelectorAll('[data-slot="badge"]')
    ).map((b) => b.textContent?.trim())
    assert.ok(
      !badges.includes(tc.removedBadgeLabel),
      `Outline ${tc.removedBadgeLabel} badge should be removed`
    )

    const checkbox = container.querySelector('[role="checkbox"]')
    assert.equal(checkbox?.getAttribute("aria-label"), tc.expectedCheckboxLabel)
    assert.equal(
      container.querySelector('button[aria-label^="Open note for"]'),
      null
    )
  })
}

test("noted rows show a sibling note button with full multiline tooltip and hint", async (t) => {
  const note =
    "Line one\nLine two with enough text to wrap across lines\n\nFinal line"
  const tx = makeTx({ note })
  const { container, document, window, flushSync } = await renderRow(t, tx)

  const noteBtn = container.querySelector(
    'button[aria-label="Open note for expense Kopi Kenangan ($45.00)"]'
  ) as unknown as TestButton | null
  assert.ok(noteBtn, "Noted row should render a note button")
  const inspectBtn = container.querySelector(
    'button[aria-label="Inspect expense Kopi Kenangan ($45.00)"]'
  ) as unknown as { contains: (node: unknown) => boolean } | null
  assert.ok(inspectBtn)
  assert.equal(inspectBtn.contains(noteBtn), false)

  flushSync(() => noteBtn.focus())
  await waitFor(() => {
    const tooltip = document.querySelector('[data-slot="tooltip-content"]')
    assert.ok(tooltip, "Focus should open the note tooltip")
  })

  const tooltip = document.querySelector('[data-slot="tooltip-content"]')!
  const noteRegion = tooltip.querySelector('[data-slot="note-tooltip-note"]')!
  assert.ok(noteRegion, "Tooltip should include the note region")
  assert.equal(noteRegion.textContent, note)
  assert.ok(noteRegion.classList.contains("whitespace-pre-wrap"))
  assert.ok(noteRegion.classList.contains("wrap-break-word"))
  assert.ok(noteRegion.classList.contains("max-h-48"))
  assert.ok(noteRegion.classList.contains("overflow-y-auto"))

  const hint = tooltip.querySelector('[data-slot="note-tooltip-hint"]')!
  assert.ok(hint, "Tooltip should include the open-full-note hint")
  assert.equal(hint.textContent?.trim(), "Click to open full note")
  assert.equal(noteRegion.contains(hint), false)
  assert.equal(tooltip.contains(hint), true)

  flushSync(() => {
    noteBtn.dispatchEvent(
      new window.MouseEvent("mouseleave", { bubbles: true })
    )
    noteBtn.blur()
  })
})

test("long unbroken notes stay intact inside the capped scroll region with the hint outside", async (t) => {
  const note = `${"LongWordWithoutAnySpaces".repeat(18)}\nSecond paragraph ${"x".repeat(120)}`
  const tx = makeTx({ note })
  const { container, document, flushSync } = await renderRow(t, tx)

  const noteBtn = container.querySelector(
    'button[aria-label="Open note for expense Kopi Kenangan ($45.00)"]'
  ) as unknown as TestButton | null
  assert.ok(noteBtn)
  flushSync(() => noteBtn.focus())
  await waitFor(() => {
    assert.ok(document.querySelector('[data-slot="tooltip-content"]'))
  })

  const tooltip = document.querySelector('[data-slot="tooltip-content"]')!
  const noteRegion = tooltip.querySelector('[data-slot="note-tooltip-note"]')!
  const hint = tooltip.querySelector('[data-slot="note-tooltip-hint"]')!
  assert.equal(noteRegion.textContent, note)
  assert.equal(hint.textContent?.trim(), "Click to open full note")
  assert.equal(noteRegion.contains(hint), false)
  assert.ok(noteRegion.classList.contains("overflow-y-auto"))
  assert.ok(noteRegion.classList.contains("max-h-48"))
})

test("keyboard scroll keys scroll an open long-note tooltip without closing it or activating the note action", async (t) => {
  const noteBtnLabel = "Open note for expense Kopi Kenangan ($45.00)"
  const tx = makeTx({ note: "Long note ".repeat(80) })
  const noteCalls: string[] = []
  const { container, document, window, flushSync } = await renderRow(t, tx, {
    onOpenTransactionNote: (id) => noteCalls.push(id),
  })

  const noteBtn = container.querySelector(
    `button[aria-label="${noteBtnLabel}"]`
  ) as unknown as TestButton | null
  assert.ok(noteBtn)
  flushSync(() => noteBtn.focus())
  await waitFor(() => {
    assert.ok(document.querySelector('[data-slot="tooltip-content"]'))
  })

  const noteRegion = document.querySelector('[data-slot="note-tooltip-note"]')!
  let scrollTop = 0
  Object.defineProperties(noteRegion, {
    clientHeight: { configurable: true, value: 100 },
    scrollHeight: { configurable: true, value: 500 },
    scrollTop: {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = Math.max(0, Math.min(400, value))
      },
    },
  })

  function keydown(key: string) {
    const event = new window.KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
    })
    flushSync(() => {
      noteBtn!.dispatchEvent(event)
    })
    return event
  }

  const arrowEvent = keydown("ArrowDown")
  assert.equal(arrowEvent.defaultPrevented, true)
  assert.ok(scrollTop > 0, "ArrowDown should scroll the note region")
  assert.deepEqual(noteCalls, [])
  assert.ok(document.querySelector('[data-slot="tooltip-content"]'))

  const beforePageDown = scrollTop
  keydown("PageDown")
  assert.ok(scrollTop > beforePageDown, "PageDown should scroll further")
  const beforeArrowUp = scrollTop
  keydown("ArrowUp")
  assert.ok(scrollTop < beforeArrowUp, "ArrowUp should scroll back up")
  const beforePageUp = scrollTop
  keydown("PageUp")
  assert.ok(scrollTop < beforePageUp, "PageUp should scroll further up")
  keydown("End")
  assert.equal(scrollTop, 400)
  keydown("Home")
  assert.equal(scrollTop, 0)
  assert.ok(document.querySelector('[data-slot="tooltip-content"]'))
  assert.deepEqual(noteCalls, [])

  const enterEvent = keydown("Enter")
  const spaceEvent = keydown(" ")
  assert.equal(enterEvent.defaultPrevented, false)
  assert.equal(spaceEvent.defaultPrevented, false)
  assert.deepEqual(noteCalls, [])
})

test("non-overflowing tooltip note leaves keyboard scroll keys unhandled", async (t) => {
  const tx = makeTx({ note: "Short note" })
  const { container, flushSync } = await renderRow(t, tx)

  const noteBtn = container.querySelector(
    'button[aria-label="Open note for expense Kopi Kenangan ($45.00)"]'
  ) as unknown as TestButton | null
  assert.ok(noteBtn)

  flushSync(() => noteBtn.focus())
  const noteRegion = document.querySelector(
    '[data-slot="note-tooltip-note"]'
  ) as HTMLElement | null
  assert.ok(noteRegion)

  Object.defineProperty(noteRegion, "clientHeight", {
    configurable: true,
    value: 192,
  })
  Object.defineProperty(noteRegion, "scrollHeight", {
    configurable: true,
    value: 120,
  })

  const arrowEvent = new KeyboardEvent("keydown", {
    key: "ArrowDown",
    bubbles: true,
    cancelable: true,
  })
  flushSync(() => noteBtn.dispatchEvent(arrowEvent))
  assert.equal(arrowEvent.defaultPrevented, false)
})

test("note button activation calls only the note-open callback", async (t) => {
  const tx = makeTx({ note: "Delivered package" })
  const noteCalls: string[] = []
  const inspectCalls: string[] = []
  const { container, flushSync } = await renderRow(t, tx, {
    onOpenTransactionNote: (id) => noteCalls.push(id),
    onSelectTransaction: (id) => inspectCalls.push(id),
  })

  const noteBtn = container.querySelector(
    'button[aria-label="Open note for expense Kopi Kenangan ($45.00)"]'
  ) as unknown as TestButton | null
  assert.ok(noteBtn)
  assert.equal(noteBtn.tagName, "BUTTON")
  assert.equal(noteBtn.type, "button")
  flushSync(() => noteBtn.click())
  assert.deepEqual(noteCalls, ["tx-1"])
  assert.deepEqual(inspectCalls, [])
})

for (const activeNote of [null, "", "   \n\t "]) {
  test(`un-noted row (${JSON.stringify(activeNote)}) renders no note button and keeps existing labels and controls`, async (t) => {
    const tx = makeTx({ note: activeNote, reviewed: 0 })
    const { container } = await renderRow(t, tx)

    assert.equal(
      container.querySelector('button[aria-label^="Open note for"]'),
      null
    )
    assert.ok(
      container.querySelector(
        'button[aria-label="Inspect expense Kopi Kenangan ($45.00)"]'
      )
    )
    assert.equal(
      container.querySelector('[role="checkbox"]')?.getAttribute("aria-label"),
      "Select expense Kopi Kenangan ($45.00)"
    )
    assert.ok(
      container.querySelector(
        'button[aria-label="Mark Kopi Kenangan as reviewed"]'
      )
    )
    assert.ok(
      Array.from(container.querySelectorAll("span")).some(
        (span) => span.textContent?.trim() === "\u2212$45.00"
      )
    )
    assert.ok(container.querySelector("svg.lucide-arrow-up-right"))
  })
}

test("primary row inspect, checkbox, and review controls stay independently operable on noted rows", async (t) => {
  const tx = makeTx({ note: "Delivered package", reviewed: 0 })
  const toggles: [string, boolean, boolean | undefined][] = []
  const inspectCalls: string[] = []
  const reviewCalls: string[][] = []
  const noteCalls: string[] = []
  const { container, flushSync } = await renderRow(t, tx, {
    onToggleRow: (id, checked, shiftKey) =>
      toggles.push([id, checked, shiftKey]),
    onSelectTransaction: (id) => inspectCalls.push(id),
    onMarkReviewed: (ids) => reviewCalls.push(ids),
    onOpenTransactionNote: (id) => noteCalls.push(id),
  })

  const inspectBtn = container.querySelector(
    'button[aria-label="Inspect expense Kopi Kenangan ($45.00)"]'
  ) as unknown as TestButton | null
  const noteBtn = container.querySelector(
    'button[aria-label="Open note for expense Kopi Kenangan ($45.00)"]'
  ) as unknown as TestButton | null
  const checkbox = container.querySelector('[role="checkbox"]') as unknown as {
    click: () => void
  }
  const reviewBtn = container.querySelector(
    'button[aria-label="Mark Kopi Kenangan as reviewed"]'
  ) as unknown as TestButton | null
  assert.ok(inspectBtn)
  assert.ok(noteBtn)
  assert.ok(reviewBtn)

  flushSync(() => inspectBtn.click())
  assert.deepEqual(inspectCalls, ["tx-1"])
  assert.deepEqual(noteCalls, [])

  flushSync(() => noteBtn.click())
  assert.deepEqual(noteCalls, ["tx-1"])
  assert.deepEqual(inspectCalls, ["tx-1"])

  flushSync(() => checkbox.click())
  assert.equal(toggles.length, 1)
  assert.equal(toggles[0]?.[0], "tx-1")
  assert.equal(toggles[0]?.[1], true)

  flushSync(() => reviewBtn.click())
  assert.deepEqual(reviewCalls, [["tx-1"]])
})

test("clicking kind and edited icon tooltips activates row inspect without opening note", async (t) => {
  const tx = makeTx({ note: "Delivered package", manual_override: 1 })
  const inspectCalls: string[] = []
  const noteCalls: string[] = []
  const { container, flushSync } = await renderRow(t, tx, {
    onSelectTransaction: (id) => inspectCalls.push(id),
    onOpenTransactionNote: (id) => noteCalls.push(id),
  })

  const kindIconTrigger = container
    .querySelector("svg.lucide-arrow-up-right")
    ?.closest("span") as HTMLElement | null
  const editedIconTrigger = container
    .querySelector("svg.lucide-pencil")
    ?.closest("span") as HTMLElement | null
  assert.ok(kindIconTrigger)
  assert.ok(editedIconTrigger)

  flushSync(() => kindIconTrigger.click())
  flushSync(() => editedIconTrigger.click())
  assert.deepEqual(inspectCalls, ["tx-1", "tx-1"])
  assert.deepEqual(noteCalls, [])
})
