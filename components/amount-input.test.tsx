import assert from "node:assert/strict"
import { test } from "node:test"
import { Window } from "happy-dom"
import { useState } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

test("amount input restores the caret after typing, separator deletion and paste", async () => {
  const window = new Window()
  const { document } = window
  const globals = { window, document, HTMLElement: window.HTMLElement }
  const previous = Object.getOwnPropertyDescriptors(globalThis)
  Object.assign(globalThis, globals)
  const client = new QueryClient({
    defaultOptions: { queries: { enabled: false } },
  })
  try {
    const { createRoot } = await import("react-dom/client")
    const { flushSync } = await import("react-dom")
    const { AmountInput } = await import("./amount-input")
    function Form() {
      const [value, setValue] = useState("1,234")
      return (
        <AmountInput currency="USD" value={value} onValueChange={setValue} />
      )
    }
    const root = createRoot(document.body as unknown as HTMLElement)
    try {
      flushSync(() =>
        root.render(
          <QueryClientProvider client={client}>
            <Form />
          </QueryClientProvider>
        )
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
    } finally {
      flushSync(() => root.unmount())
    }
  } finally {
    client.clear()
    await window.happyDOM.close()
    for (const name of Object.keys(globals)) {
      if (previous[name])
        Object.defineProperty(globalThis, name, previous[name])
      else Reflect.deleteProperty(globalThis, name)
    }
  }
})
