---
title: Dialog sticks open showing empty closed-state content after Cancel
date: 2026-12-15
category: ui-bugs
module: Transactions
problem_type: ui_bug
component: frontend
symptoms:
  - After Cancel, the merge dialog stays on screen showing "Combining 0 transactions" with an empty body and a disabled submit button.
  - The X and Cancel buttons appear greyed out; clicking them does nothing. Only a page reload dismisses the popup.
root_cause: wrong_api
resolution_type: code_fix
severity: medium
tags: [base-ui, dialog, react-key, remount, session-key, controlled-state]
framework_version: "@base-ui/react 1.9.0"
related_components: [frontend]
---

# Dialog sticks open showing empty closed-state content after Cancel

## Problem

The transaction merge and bulk-edit dialogs could not be closed after Cancel: the popup remained visible with its closed-state copy ("Combining 0 transactions into one entry..."), an empty body, and a disabled submit button, and further X/Cancel clicks were no-ops. The dialogs' content carried a React `key` derived from the open-session key — a pattern added so reopening a dialog remounts it with fresh draft state.

## Symptoms

- Select two transactions, open Merge -> Combine transactions (correctly shows "Combining 2 transactions..."), click Cancel.
- The dialog does not close. It now shows "Combining 0 transactions..." with no form body.
- Clicking X or Cancel again does nothing; Combine stays disabled. Reloading the page is the only escape.

## What Didn't Work

- Suspecting a hung merge mutation first: the greyed-out buttons looked like a never-settling request holding `isPending` true. The mutation had in fact settled — the stuck popup was the *closed-state* render (session dropped to `null`, empty transactions), not a pending one.
- Suspecting an empty session snapshot at open time: the dialog correctly showed 2 transactions while open, so the snapshot was fine; the corruption happened during the close transition itself.

## Solution

Never put a session-varying `key` on `DialogContent`. Key the whole dialog component in its host instead, with a session key that keeps increasing across close/reopen cycles and is retained (not reset) while closed:

```tsx
// Host: the key lives on the dialog component, not on DialogContent.
<ManualMergeDialog key={retainedKey} mode={...} transactions={...} />

// DialogContent: no key prop.
<DialogContent className="...">
```

The session counter lives in a tracker (`createDialogSessionTracker` in `components/transactions/transactions-view-hooks.ts`) that survives close — deriving the next key from the previous *session* restarts it at 1 after close nulls the session — and the host retains the last key while closed (`useRetainedSessionKey` in `components/transactions/transaction-ledger-dialogs.tsx`), so the closed instance is not remounted mid-close and can animate out per `useHasOpened`. The next open still receives a fresh monotonic key and remounts with reset draft state.

## Why This Works

Closing sets the session to `null`, which changes every derived prop at once: mode, transactions, and — with `key={sessionKey}` on `DialogContent` — the React key (1 -> undefined). React remounts the content in the same commit that closes the dialog. The fresh content renders with closed-state props and, as observed in the browser, stays presented even though the controlled `open` prop is now false. Every subsequent close attempt is a no-op because the session is already `null` and nothing changes state to unmount it. Removing the content key eliminates the mid-close remount; keying the whole component in the host confines remounts to open transitions, where a fresh instance under `open={mode !== null}` presents correctly; retaining the last key on close prevents a remount during the close commit itself.

## Prevention

- Never put a changing React `key` on `DialogContent` (or other presented overlay content) when the key value can change during close — including the common `key={sessionKey}` where the closed state passes `undefined` or `0`.
- To reset dialog state per open session, key the whole dialog component in its host with a monotonic key whose counter survives close, and retain the last key while closed so the closing instance is not remounted mid-close.
- When reviewing controlled `Dialog`/`Popover`/`Select` changes, check key stability across the full open -> close -> reopen cycle, not only the open state. Related: [popover-open-state-reopens-after-disabled-toggle.md](./popover-open-state-reopens-after-disabled-toggle.md) (masking vs clearing controlled open state) and [transaction-discard-prompt-reopens-after-navigation.md](./transaction-discard-prompt-reopens-after-navigation.md) (controlled confirmation reappearing after close).
- This repo has no DOM/component test infrastructure (node:test pure-logic tests only), so this failure shape has no automated regression test today; the pure session-key contract is pinned in `transactions-view-hooks.test.ts`, and the stuck-dialog behavior was reproduced and re-verified with a headless-browser open/cancel/reopen cycle during the fix (per this session's conclusion; no harness artifact is committed). Adding DOM test tooling would be the durable check for this class.

## Related

- [popover-open-state-reopens-after-disabled-toggle.md](./popover-open-state-reopens-after-disabled-toggle.md) — controlled overlay presented contrary to intended state; sibling symptom family, different mechanism.
- [transaction-discard-prompt-reopens-after-navigation.md](./transaction-discard-prompt-reopens-after-navigation.md) — Transactions controlled dialog reappearing after close because pending state was masked, not cleared.
- [zustand-client-ui-store-pitfalls.md](../design-patterns/zustand-client-ui-store-pitfalls.md) — endorses keying a dialog by open session in the host; this doc adds the guardrails that endorsement needs (not on `DialogContent`, monotonic across close, retain last key on close).
- [reuse-shadcn-controls-in-feature-forms.md](../design-patterns/reuse-shadcn-controls-in-feature-forms.md) — keep the overlay root mounted while closing; this doc is the `Dialog` analogue at the key level.
