import assert from "node:assert/strict"
import { test } from "node:test"
import { useState } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderInDom } from "./transactions/dom-test-utils"

test("amount input restores the caret after typing, separator deletion and paste", async (t) => {
  const client = new QueryClient({
    defaultOptions: { queries: { enabled: false } },
  })
  const { document, window, flushSync } = await renderInDom(
    t,
    async () => {
      const { AmountInput } = await import("./amount-input")
      function Form() {
        const [value, setValue] = useState("1,234")
        return (
          <AmountInput currency="USD" value={value} onValueChange={setValue} />
        )
      }
      return (
        <QueryClientProvider client={client}>
          <Form />
        </QueryClientProvider>
      )
    },
    { cleanup: () => client.clear() }
  )
  const input = document.querySelector("input")!
  input.focus()
  function check(value: string, caret: number) {
    assert.deepEqual(
      [input.value, input.selectionStart, input.selectionEnd],
      [value, caret, caret]
    )
  }
  function key(key: string, caret: number) {
    input.setSelectionRange(caret, caret)
    flushSync(() =>
      input.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key,
          bubbles: true,
          cancelable: true,
        })
      )
    )
  }
  function paste(text: string, start: number, end: number) {
    input.setSelectionRange(start, end)
    const clipboardData = new window.DataTransfer()
    clipboardData.setData("text", text)
    flushSync(() =>
      input.dispatchEvent(
        new window.ClipboardEvent("paste", {
          clipboardData,
          bubbles: true,
          cancelable: true,
        })
      )
    )
  }

  // Use the native setter to simulate browser input past React's value tracker.
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value"
  )!.set!
  setter.call(input, "1,9234")
  input.setSelectionRange(3, 3)
  flushSync(() =>
    input.dispatchEvent(new window.InputEvent("input", { bubbles: true }))
  )
  check("19,234", 2)
  key("Backspace", 3)
  check("1,234", 1)
  paste("56", 2, 3)
  check("15,634", 4)
  key("Delete", 2)
  check("1,534", 3)
  paste("-100", 0, input.value.length)
  check("100", 3)
})
