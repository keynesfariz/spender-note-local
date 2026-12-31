import assert from "node:assert/strict"
import { test } from "node:test"

import { renderInDom } from "./dom-test-utils"

test("TransactionForm opens on the Note tab when requested", async (t) => {
  const { container } = await renderInDom(t, async () => {
    const { TransactionForm } = await import("./transaction-form")
    return (
      <TransactionForm
        details={<div>Details section content</div>}
        note={{ value: "Delivered package", onChange: () => {} }}
        initialTab="note"
      />
    )
  })

  const noteTab = Array.from(container.querySelectorAll('[role="tab"]')).find(
    (tab) => tab.textContent?.includes("Note")
  )
  assert.ok(noteTab)
  assert.equal(noteTab.getAttribute("aria-selected"), "true")
  const textarea = container.querySelector("textarea")
  assert.equal(textarea?.value, "Delivered package")
})

test("TransactionForm keeps the Details tab active by default", async (t) => {
  const { container } = await renderInDom(t, async () => {
    const { TransactionForm } = await import("./transaction-form")
    return (
      <TransactionForm
        details={<div>Details section content</div>}
        note={{ value: "Delivered package", onChange: () => {} }}
      />
    )
  })

  const tabs = Array.from(container.querySelectorAll('[role="tab"]'))
  const detailsTab = tabs.find((tab) => tab.textContent?.includes("Details"))
  const noteTab = tabs.find((tab) => tab.textContent?.includes("Note"))
  assert.ok(detailsTab)
  assert.ok(noteTab)
  assert.equal(detailsTab.getAttribute("aria-selected"), "true")
  assert.equal(noteTab.getAttribute("aria-selected"), "false")
  assert.equal(container.querySelector("textarea"), null)
})
