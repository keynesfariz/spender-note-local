---
title: Avoid render-time mutations, no-op array allocations, and reactive DOM refs in Zustand stores
date: 2026-12-03
category: design-patterns
module: Frontend Stores
problem_type: best_practice
component: frontend
symptoms:
  - "Migrating local useState adjustment-during-render patterns directly to Zustand triggers external store mutations during render."
  - "Calling clearSelection() on filter changes allocates a new empty array and re-renders subscribers even when selection is already empty."
  - "Storing DOM trigger elements in Zustand state requires a useEffect ref mirror for dialog finalFocus."
root_cause: state_management_antipattern
resolution_type: code_fix
severity: medium
tags: [zustand, react, state-management, performance, refs, frontend]
---

# Avoid render-time mutations, no-op array allocations, and reactive DOM refs in Zustand stores

## Problem

When migrating local `useState` state-sprawl in client components (`TransactionsView`, `AccountsView`, `ManualImportView`) into Zustand stores (`stores/transaction-ledger-store.ts`, `stores/accounts-ui-store.ts`, `stores/manual-import-store.ts`), three subtle bugs/inefficiencies surfaced during simplification review:

1. **Render-time external store mutations**: React's `useState` pattern of adjusting state during render (`if (previousItems !== items) { setPreviousItems(items); setSelectedIds(...) }`) is invalid once `selectedIds` moves to a Zustand store subscribed to by sibling components (`TransactionList`). Calling `toggleSelectAll` or `clearSelection` during `TransactionsView`'s render mutates an external store mid-render.
2. **No-op allocations breaking reference equality**: Unconditional `set({ selectedIds: [] })` in `clearSelection` (or `toggleSelectAll(ids, false)` / `toggleRow(id, false)`) allocates a fresh `[]` on every call. Because `clearSelection()` runs on every filter change, all `selectedIds` subscribers re-render even when nothing was selected.
3. **Reactive DOM refs**: Storing `formTrigger: HTMLButtonElement | null` in Zustand state forced `AccountsView` to mirror it into a `useRef` via `useEffect` solely to pass a `RefObject` to `AccountFormDialog`'s `finalFocus`.

## Solution

1. **Move store synchronization out of render into `useEffect`**:
   In [transactions-view.tsx](../../../components/transactions/transactions-view.tsx), prune stale `selectedIds` and clear selection on `pageOutOfRange` inside `useEffect`, and call `useTransactionLedgerStore.getState().resetLedgerUI()` on unmount.
2. **Return `state` unchanged on no-op store updates**:
   In [transaction-ledger-store.ts](../../../stores/transaction-ledger-store.ts):
   ```ts
   clearSelection: () =>
     set((state) => (state.selectedIds.length === 0 ? state : { selectedIds: [] })),
   ```
   Apply the same guard to `toggleSelectAll` (`!checked && state.selectedIds.length === 0`) and `toggleRow` (`!checked && !state.selectedIds.includes(id)`).
3. **Keep DOM refs outside reactive Zustand state**:
   In [accounts-ui-store.ts](../../../stores/accounts-ui-store.ts), export a plain module ref object `accountsFormTriggerRef = { current: null as HTMLButtonElement | null }`, assign `.current` directly in `openCreateAccount` / `openEditAccount`, and pass it directly to `AccountFormDialog` without a `useEffect` mirror.
4. **Batch multi-field transitions into one `set(...)`**:
   In [manual-import-store.ts](../../../stores/manual-import-store.ts), `finishFileRead` computes the validation result and writes `rawJson`, `validation`, and `requestedStep` in a single `set(...)` call rather than chaining `updateRawJson` + `validateAndPreview`.

## Prevention

When adding or migrating to a Zustand store in `stores/`:
- Never call store setters during a React component's render body; move derived cleanup into `useEffect` or the event handler that caused the change.
- Guard array/object reset actions to return `state` when already empty/unchanged so selector subscribers skip no-op re-renders.
- Keep imperative DOM references (`HTMLButtonElement`, `AbortController`) in non-reactive ref objects, never in reactive store state.
- Combine coupled state transitions into a single `set(...)` call to avoid back-to-back synchronous notifications.
