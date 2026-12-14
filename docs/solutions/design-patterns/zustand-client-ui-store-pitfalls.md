---
title: Scope Zustand to cross-component workflows; keep ephemeral page UI and DOM refs in React
date: 2026-12-03
last_updated: 2026-12-15
category: design-patterns
module: Frontend Stores
problem_type: best_practice
component: frontend
symptoms:
  - "Ephemeral single-page dialog and row-selection state in module-level Zustand stores requires manual unmount cleanup effects and leaks across mounts."
  - "Storing DOM trigger elements in Zustand state or module-level singleton refs bypasses React lifecycle cleanup."
  - "Subscribing to 20+ individual store selectors in one component creates noisy boilerplate and redundant subscriptions."
root_cause: state_management_antipattern
resolution_type: code_fix
severity: medium
tags: [zustand, react, state-management, performance, refs, frontend]
---

# Scope Zustand to cross-component workflows; keep ephemeral page UI and DOM refs in React

## Problem

Earlier refactors migrated local `useState` in `TransactionsView`, `AccountsView`, and `ManualImportView` into module-level Zustand stores. Two of those stores (`accounts-ui-store` and `transaction-ledger-store`) only held ephemeral single-page UI state (dialog open flags, row selection, and a modal focus trigger ref):

1. **Global singleton lifecycle mismatch**: Module-level stores survive component unmounts, forcing manual `useEffect(() => () => resetStore(), [])` cleanup hacks and risking state leakage under React Strict Mode.
2. **Module-level DOM refs**: Exporting a mutable module-level `accountsFormTriggerRef` held a DOM `HTMLButtonElement` outside React's lifecycle.
3. **Render-time sync and effect chains**: Reconciling out-of-range pagination and stale `selectedIds` via cascading `useEffect`s (or calling setters during render) caused extra render passes and intermediate empty-page flashes.
4. **Selector sprawl**: `ManualImportView` subscribed to 25 individual `useManualImportStore((s) => s.xxx)` selectors.

## Solution

1. **Keep ephemeral single-page UI state and DOM refs in React**:
   - Removed `stores/accounts-ui-store.ts` and `stores/transaction-ledger-store.ts`.
   - Moved dialog visibility and `formTriggerRef` (`useRef<HTMLButtonElement>(null)`) into [accounts-view.tsx](../../../components/accounts/accounts-view.tsx), keying `AccountFormDialog` by account ID and open session in its host (`AccountFormDialogHost` in [accounts-view-dialogs.tsx](../../../components/accounts/accounts-view-dialogs.tsx)) instead of resetting during render. Session-keying a dialog carries guardrails: put the key on the whole dialog component in the host (never on `DialogContent`, whose remount mid-close can strand it presented), make the session key monotonic across close/reopen, and retain the last key while closed — see [base-ui-dialog-content-key-remount-sticks-open.md](../ui-bugs/base-ui-dialog-content-key-remount-sticks-open.md).
   - Moved ledger selection and modal state into [transactions-view.tsx](../../../components/transactions/transactions-view.tsx), deriving visible selection via pure helpers in [transaction-ledger.ts](../../../lib/transaction-ledger.ts).
2. **Reserve Zustand for multi-step or cross-component client workflows**:
   - Kept [manual-import-store.ts](../../../stores/manual-import-store.ts) for the 3-step manual import wizard (async file-read revision guards, draft JSON parsing, and row deselection shared across sibling step components).
   - Consolidated individual selector subscriptions across `components/import/*.tsx` into grouped slice selectors using `useShallow` from `zustand/react/shallow`.
   - Batch coupled state transitions (such as `finishFileRead`) into a single `set(...)` call, and return `state` unchanged on no-op resets so subscribers skip unnecessary re-renders.

## Prevention

Before creating a Zustand store in `stores/`:
- **Use local `useState` / `useRef`** for single-page modals, row selection, and DOM focus refs so state lifecycle matches component mount/unmount automatically.
- **Use TanStack Query** for server state and **`nuqs` URL params** for shareable filters/pagination.
- **Use Zustand** only for genuinely cross-component or multi-step client state machines (like the manual import wizard), always reading slices with `useShallow` and keeping imperative DOM refs out of module scope.
- **Key dialogs by open session only in the host**: whole-component key, monotonic increments surviving close, last key retained while closed; never key `DialogContent` with a value that changes on close ([base-ui-dialog-content-key-remount-sticks-open.md](../ui-bugs/base-ui-dialog-content-key-remount-sticks-open.md)).
