"use client"

import * as React from "react"
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes"

function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      {...props}
    >
      <ThemeHotkey />
      {children}
    </NextThemesProvider>
  )
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  )
}

function hasModifierKey(event: KeyboardEvent) {
  return event.metaKey || event.ctrlKey || event.altKey
}

function isThemeToggleKeyEvent(event: KeyboardEvent) {
  if (event.defaultPrevented || event.repeat || hasModifierKey(event)) {
    return false
  }
  return event.key.toLowerCase() === "d" && !isTypingTarget(event.target)
}

function ThemeHotkey() {
  const { resolvedTheme, setTheme } = useTheme()

  const onKeyDown = React.useEffectEvent((event: KeyboardEvent) => {
    if (!isThemeToggleKeyEvent(event)) {
      return
    }

    setTheme(resolvedTheme === "dark" ? "light" : "dark")
  })

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => onKeyDown(event)
    window.addEventListener("keydown", handleKeyDown)

    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [])

  return null
}

export { ThemeProvider }
