---
title: Popover reopens unexpectedly after disabled prop resets to false
date: 2026-12-08
category: ui-bugs
module: DatePicker
problem_type: ui_bug
component: frontend
symptoms:
  - Disabling an open DatePicker hides the popover, but re-enabling it causes the popover to pop back open without user interaction.
root_cause: logic_error
resolution_type: code_fix
severity: medium
tags: [react, popover, controlled-state, disabled, date-picker, refactoring]
---

# Popover reopens unexpectedly after disabled prop resets to false

## Problem

When refactoring `components/date-picker.tsx` to simplify complexity, replacing a state reset on `disabled` with a derived `open={!disabled && open}` prop hid the popover while disabled, but left the underlying `open` state `true`. When `disabled` later returned to `false` (for example after an async save completed), the popover unexpectedly reopened on its own.

## Symptoms

- Open a `DatePicker` popover, then trigger a state change that sets `disabled={true}` on the picker.
- The popover disappears while disabled, then immediately reopens as soon as `disabled` returns to `false`.

## What Didn't Work

- Passing `open={!disabled && open}` alone to `<Popover>` without resetting `open` state: this masks the open state during the disabled window instead of closing it, so the stale `true` value resurfaces once `disabled` clears.

## Solution

Reset `open` to `false` when `disabled` transitions to `true` (using React's render-time previous-prop state pattern) and guard `onOpenChange` so `nextOpen: true` is ignored while disabled:

```tsx
const [open, setOpen] = useState(false)
const [prevDisabled, setPrevDisabled] = useState(disabled)
if (disabled !== prevDisabled) {
  setPrevDisabled(disabled)
  if (disabled) setOpen(false)
}

<Popover
  open={!disabled && open}
  onOpenChange={(nextOpen, { event }) => {
    if (disabled && nextOpen) return
    if (nextOpen) setKeyboardOpen(isKeyboardActivation(event))
    setOpen(nextOpen)
  }}
>
```

## Why This Works

Tracking `prevDisabled` ensures `setOpen(false)` runs on the render where `disabled` becomes `true`, permanently clearing the open state rather than merely masking it. Guarding `onOpenChange` prevents any in-flight open event from setting `open` back to `true` while disabled.

## Prevention

- Never replace a state-clearing transition on a `disabled` prop with a boolean mask (`open={!disabled && open}`) unless you also reset the underlying state when `disabled` becomes `true`.
- When reviewing refactors of controlled `Popover`, `Dialog`, or `Select` components, check what happens to local `open` state across a `disabled: false -> true -> false` cycle.

## Related Issues

- `docs/solutions/ui-bugs/transaction-discard-prompt-reopens-after-navigation.md`
