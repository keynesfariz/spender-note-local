import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { Window } from "happy-dom"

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

test("Expense row renders minus signed expense-ink amount, directional icon, no kind badge, and unsigned aria labels", async (t) => {
  const { container } = await renderRow(
    t,
    makeTx({ kind: "expense", amount_minor: 4500, currency: "USD" })
  )

  const amountEl = container.querySelector('[data-slot="transaction-amount"]')
  assert.ok(amountEl, "Amount element should render")
  assert.equal(amountEl.textContent, "\u2212$45.00")
  assert.ok(amountEl.className.includes("text-expense"))

  const iconEl = container.querySelector('[data-slot="transaction-kind-icon"]')
  assert.ok(iconEl, "Directional kind icon should render")
  assert.equal(iconEl.getAttribute("aria-hidden"), "true")

  const badges = Array.from(
    container.querySelectorAll('[data-slot="badge"]')
  ).map((b) => b.textContent?.trim())
  assert.ok(!badges.includes("Expense"), "Outline kind badge should be removed")

  const checkbox = container.querySelector('[role="checkbox"]')
  assert.equal(
    checkbox?.getAttribute("aria-label"),
    "Select expense Kopi Kenangan ($45.00)"
  )
  const inspectBtn = container.querySelector(
    'button[aria-label^="Inspect expense"]'
  )
  assert.equal(
    inspectBtn?.getAttribute("aria-label"),
    "Inspect expense Kopi Kenangan ($45.00)"
  )
})

test("Income row renders plus signed income-ink amount, directional icon, and no kind badge", async (t) => {
  const { container } = await renderRow(
    t,
    makeTx({
      kind: "income",
      remark: "Monthly Salary",
      amount_minor: 150000,
      currency: "USD",
    })
  )

  const amountEl = container.querySelector('[data-slot="transaction-amount"]')
  assert.equal(amountEl?.textContent, "+$1,500.00")
  assert.ok(amountEl?.className.includes("text-income"))
  assert.ok(container.querySelector('[data-slot="transaction-kind-icon"]'))

  const badges = Array.from(
    container.querySelectorAll('[data-slot="badge"]')
  ).map((b) => b.textContent?.trim())
  assert.ok(!badges.includes("Income"), "Outline kind badge should be removed")
})

test("Cross-currency transfer row renders unsigned arrow amount in muted ink with directional icon and no kind badge", async (t) => {
  const { container } = await renderRow(
    t,
    makeTx({
      kind: "transfer",
      remark: "FX Transfer",
      account_name: "BCA",
      destination_account_name: "Wise USD",
      amount_minor: 500000,
      currency: "IDR",
      destination_amount_minor: 3200,
      destination_currency: "USD",
    })
  )

  const amountEl = container.querySelector('[data-slot="transaction-amount"]')
  assert.ok(amountEl?.textContent?.includes("→"))
  assert.ok(!amountEl?.textContent?.startsWith("+"))
  assert.ok(!amountEl?.textContent?.startsWith("\u2212"))
  assert.ok(amountEl?.className.includes("text-muted-foreground"))
  assert.ok(container.querySelector('[data-slot="transaction-kind-icon"]'))

  const badges = Array.from(
    container.querySelectorAll('[data-slot="badge"]')
  ).map((b) => b.textContent?.trim())
  assert.ok(
    !badges.includes("Transfer"),
    "Outline kind badge should be removed"
  )
})
