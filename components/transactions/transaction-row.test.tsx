import { Window } from "happy-dom"
import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"

import type { TransactionListItem } from "@/lib/api/types.generated"
import { DEFAULT_NUMBER_FORMAT } from "@/lib/number-format"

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

async function renderRow(t: TestContext, tx: TransactionListItem) {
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
    getComputedStyle: window.getComputedStyle.bind(window),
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
  const { TransactionRow } = await import("./transaction-row")

  const container = document.createElement("ul")
  document.body.appendChild(container)
  const root = createRoot(container as unknown as Element)
  cleanups.push(() => {
    flushSync(() => {
      root.unmount()
    })
  })
  flushSync(() => {
    root.render(
      <TransactionRow
        tx={tx}
        accountType="wallet"
        categoryIcon={undefined}
        timezone="UTC"
        isSelected={false}
        separated={false}
        actionsDisabled={false}
        numberFormat={DEFAULT_NUMBER_FORMAT}
        onToggleRow={() => {}}
        onSelectTransaction={() => {}}
        onMarkReviewed={() => {}}
      />
    )
  })
  return { container }
}

const ROW_CASES = [
  {
    name: "expense",
    tx: makeTx({ kind: "expense", amount_minor: 4500, currency: "USD" }),
    expectedSignedAmount: "$45.00",
    expectedUnsignedAmount: "$45.00",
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
    expectedUnsignedAmount: "$1,500.00",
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
    expectedUnsignedAmount: "IDR\u00a0500,000 → $32.00",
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
    assert.ok(
      inspectBtn.textContent?.includes(tc.expectedSignedAmount),
      `Expected row to display ${tc.expectedSignedAmount}`
    )
    assert.ok(
      inspectBtn.querySelector('svg[aria-hidden="true"]'),
      "Directional kind icon SVG should render"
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
  })
}
