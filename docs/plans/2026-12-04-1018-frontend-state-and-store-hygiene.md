# Frontend State & Store Hygiene

## Problem Statement

Several frontend features rely on React and Zustand anti-patterns: calling state setters during render to synchronize props, chaining multiple `useEffect` hooks to reconcile pagination and selection after render, storing a mutable DOM element reference in a module-level singleton outside React's lifecycle, keeping ephemeral single-page dialog state in global Zustand stores that require manual unmount cleanup, and subscribing to 25 individual store selectors in a single component. These patterns cause redundant render passes, subtle focus/cleanup bugs, and brittle state coupling.

## Solution

Replace render-time state synchronization with idiomatic React keying/reset patterns, derive bounded pagination and valid selections without effect chains, move ephemeral dialog state and trigger focus refs back into local React state/refs, and consolidate store subscriptions using shallow-compared grouped selectors.

## User Stories

1. As a frontend engineer, I want the account form dialog to reset cleanly via React keying or open-transition handlers instead of calling `setState` during render, so that form state never triggers double-render warnings or stale field flashes.
2. As a user editing multiple accounts in sequence, I want opening the account form for a different account to immediately display that account's details without stale values from the previous edit, so that I do not accidentally overwrite the wrong account.
3. As a frontend engineer, I want the transaction inspector hook to avoid calling `resetInspector` during render when the active transaction changes, so that draft initialization follows React's render purity rules.
4. As a user stepping through transactions in the inspector (including after Magic enrichment), I want the draft to switch cleanly to the newly selected transaction without losing unsaved edits unexpectedly or flickering, so that reviewing transactions feels snappy and reliable.
5. As a frontend engineer, I want out-of-range page numbers and stale selected transaction IDs derived or clamped during render/navigation instead of reconciled in three cascading `useEffect` hooks, so that the transaction ledger avoids extra render cycles and intermediate empty-page flashes.
6. As a user deleting or filtering transactions on the last page, I want the list to stay on a valid page and clear selection for removed rows without a visible jump or empty flash, so that bulk triage feels smooth.
7. As a frontend engineer, I want the accounts form trigger ref managed inside React (e.g., via `useRef` or component callback) instead of a module-level mutable singleton, so that focus restoration works safely across remounts and strict mode.
8. As a user closing the account form dialog with the keyboard, I want focus to return reliably to the button that opened the dialog, so that keyboard navigation remains accessible.
9. As a frontend engineer, I want ephemeral single-page dialog state (such as open/closed modal flags on the accounts and transactions pages) kept in local component state rather than global Zustand stores that require manual unmount cleanup effects, so that state lifecycle matches component lifecycle automatically.
10. As a frontend engineer, I want the manual import view to read related store slices with grouped shallow selectors rather than 25 separate store subscriptions, so that the component is readable and avoids unnecessary subscription overhead.

## Implementation Decisions

- **Account form reset:** Key the inner form component by account identity and open session (or initialize state on dialog open) and remove the `previous` prop-tracking render-time `setState` block.
- **Transaction inspector draft reset:** Move draft re-initialization out of render—either by keying the inspector form on transaction identity or by deriving/syncing draft state cleanly on transaction selection transitions without mutating state mid-render.
- **Derived pagination & selection:** Compute effective clamped `page` / `skippedPage` and effective `selectedIds` (intersected with visible/available items) as derived values rather than `useEffect` reconciliation loops; update URL query params only on explicit user navigation or mutation completion.
- **Localize ephemeral UI state & focus refs:** Replace the module-level mutable trigger ref in the accounts UI store with a React `useRef` scoped to the accounts view. Move single-page dialog visibility state out of global Zustand stores into local page state (or a page-scoped context if needed), removing manual unmount-reset `useEffect`s.
- **Grouped Zustand selectors:** Replace the 25 individual `useManualImportStore` selector calls in the manual import view with cohesive slice selectors (using `useShallow`) aligned with each wizard step.

## Testing Decisions

- **What makes a good test:** Verify externally observable state transitions (clamped page calculation, selection intersection, draft reset on transaction change, grouped store actions) without asserting internal React hook call counts or private state shapes.
- **Modules to test:** Pure pagination/selection derivation helpers, transaction draft/inspector state transitions, and manual import store actions/selectors.
- **Prior art:** Follow the existing unit test style in the transaction draft tests (`lib/transaction-draft.test.ts`), plus full TypeScript and Next.js build checks.

## Out of Scope

- Replacing Zustand where cross-component or persisted client state is genuinely needed (e.g., multi-step manual import wizard state).
- Changing TanStack Query caching policies or backend pagination APIs.
- Splitting the oversized UI components themselves (covered in the UI monolith decomposition spec).

## Further Notes

- Removing render-time `setState` calls and effect chains should be verified in React Strict Mode in development to ensure no stale closures or double-invocation regressions appear.
