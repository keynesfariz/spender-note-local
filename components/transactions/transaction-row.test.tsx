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

async function renderRow(t: TestContext, tx: TransactionListItem) {
  return renderInDom(
    t,
    async () => {
      const { TransactionRow } = await import("./transaction-row")
      return (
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
    },
    { containerTag: "ul" }
  )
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
    const amountEl = Array.from(inspectBtn.querySelectorAll("span")).find(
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
      inspectBtn.querySelector(`svg.${tc.expectedKindIconClass}`),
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
  })
}
