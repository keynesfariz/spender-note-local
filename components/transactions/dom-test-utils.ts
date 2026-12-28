import { Window } from "happy-dom"
import type { ReactElement } from "react"
import type { TestContext } from "node:test"

type RenderInDomOptions = {
  containerTag?: "div" | "ul"
  globals?: Record<string, unknown>
  cleanup?: () => void | Promise<void>
}

export async function renderInDom(
  t: TestContext,
  loadElement: () => Promise<ReactElement>,
  {
    containerTag = "div",
    globals: extraGlobals = {},
    cleanup,
  }: RenderInDomOptions = {}
) {
  const window = new Window()
  const { document } = window
  const previous = Object.getOwnPropertyDescriptors(globalThis)
  const globals: Record<string, unknown> = {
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
    ...extraGlobals,
  }
  const cleanups: (() => void)[] = []
  t.after(async () => {
    try {
      for (const fn of cleanups) fn()
      await cleanup?.()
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
  const element = await loadElement()

  const container = document.createElement(containerTag)
  document.body.appendChild(container)
  const root = createRoot(container as unknown as Element)
  cleanups.push(() => {
    flushSync(() => {
      root.unmount()
    })
  })
  flushSync(() => {
    root.render(element)
  })
  return { container, document, window, flushSync }
}
