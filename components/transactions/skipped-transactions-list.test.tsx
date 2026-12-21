import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { Window } from "happy-dom"
import { categoriesQuery } from "@/lib/api/categories"
import { localeQuery } from "@/lib/api/settings"
import type { GhostRowItem } from "@/lib/api/types.generated"

function skippedRow(emailId: string): GhostRowItem {
  return {
    email_id: emailId,
    from_address: "bank@example.com",
    sender_email: "bank@example.com",
    subject: emailId,
    amount_minor: 1200,
    currency: "USD",
    occurred_at_utc: "",
    merchant_raw: null,
    category: null,
    account_id: null,
    account_name: null,
    payment_method_raw: null,
    triage_signature_key: "",
    triage_subject_pattern: "",
    triage_body_cue: "Short cue",
    isForeignCurrency: false,
  }
}

async function renderList(
  t: TestContext,
  withoutDraft: boolean,
  responses: Response[]
) {
  const window = new Window()
  const { document } = window
  const requests: string[] = []
  const previous = Object.getOwnPropertyDescriptors(globalThis)
  const globals = {
    window,
    document,
    HTMLElement: window.HTMLElement,
    fetch: async (url: string) => {
      requests.push(url)
      const response = responses.shift()
      assert.ok(response, "Unexpected request: " + url)
      return response
    },
  }
  const client = new QueryClient()
  let unmount: (() => void) | undefined = undefined
  t.after(async () => {
    try {
      unmount?.()
      client.clear()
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
  client.setQueryDefaults(categoriesQuery().queryKey, { enabled: false })
  client.setQueryDefaults(localeQuery().queryKey, { enabled: false })
  const { createRoot } = await import("react-dom/client")
  const { flushSync } = await import("react-dom")
  const { SkippedTransactionsList } =
    await import("./skipped-transactions-list")
  const root = createRoot(document.body as unknown as HTMLElement)
  unmount = () => flushSync(() => root.unmount())
  const unexpectedAction = () => assert.fail("Preview triggered a list action")
  const rows = [skippedRow("first"), skippedRow("second")]
  flushSync(() =>
    root.render(
      <QueryClientProvider client={client}>
        <SkippedTransactionsList
          data={{ rows, isLoading: false, errorMessage: null }}
          triage={{
            withoutDraft,
            triageError: null,
            pendingTriageVerdict: null,
            isUndoing: false,
          }}
          pagination={{
            page: 1,
            totalPages: 1,
            onPageChange: unexpectedAction,
          }}
          actions={{
            onWithoutDraftChange: unexpectedAction,
            onCardPayment: unexpectedAction,
            onTriageVerdict: unexpectedAction,
          }}
        />
      </QueryClientProvider>
    )
  )
  const items = document.querySelectorAll("li")
  function click(index: number, label: string) {
    const button = Array.from(items[index].querySelectorAll("button")).find(
      (el) => el.textContent === label
    )
    assert.ok(button, "Missing button: " + label)
    flushSync(() => button.click())
    return button
  }
  async function waitForText(index: number, text: string) {
    const item = items[index]
    for (let i = 0; i < 100 && !item.textContent.includes(text); i++)
      await delay(5)
    assert.ok(item.textContent.includes(text), item.textContent)
  }
  return { items, requests, click, waitForText }
}

test("Ready to add loads only expanded emails and hides them independently", async (t) => {
  const { items, requests, click, waitForText } = await renderList(t, false, [
    Response.json({ cleanedText: "Receipt\n<em>Paid</em>" }),
    Response.json({ cleanedText: "Other receipt" }),
  ])
  assert.deepEqual(requests, [])
  const toggle = click(0, "Show email")
  assert.equal(toggle.getAttribute("aria-expanded"), "true")
  assert.match(items[0].textContent, /Loading email/)
  await waitForText(0, "Receipt\n<em>Paid</em>")
  const preview = items[0].querySelector('[aria-label="Email body"]')
  assert.equal(preview?.getAttribute("tabindex"), "0")
  assert.deepEqual(requests, ["/api/triage/skipped/first"])
  click(1, "Show email")
  await waitForText(1, "Other receipt")
  click(0, "Hide email")
  assert.equal(toggle.getAttribute("aria-expanded"), "false")
  assert.doesNotMatch(items[0].textContent, /Receipt/)
  assert.match(items[1].textContent, /Other receipt/)
  assert.deepEqual(requests, [
    "/api/triage/skipped/first",
    "/api/triage/skipped/second",
  ])
})

test("Needs details can retry a failed email request and show an empty body", async (t) => {
  const { click, waitForText, requests } = await renderList(t, true, [
    Response.json({ error: "Email unavailable" }, { status: 503 }),
    Response.json({ cleanedText: "" }),
  ])
  click(1, "Show email")
  await waitForText(1, "Email unavailable")
  click(1, "Retry")
  await waitForText(1, "No email body available.")
  assert.deepEqual(requests, [
    "/api/triage/skipped/second",
    "/api/triage/skipped/second",
  ])
})
