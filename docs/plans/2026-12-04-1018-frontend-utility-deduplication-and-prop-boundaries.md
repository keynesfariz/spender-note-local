# Frontend Utility Deduplication & Prop Boundaries

## Problem Statement

Common frontend concerns—invalidating account-related queries, formatting unknown errors into user-facing messages, styling account-type badges, managing auto-dismissing toast timers, and tracking mutation pending/error states—are copy-pasted across multiple components. In addition, the transaction ledger passes 35+ props grouped into four ad-hoc objects into the transaction list, which immediately unpacks and re-forwards half of them to the filter bar, creating tight coupling and noisy diffs whenever a filter or action changes.

## Solution

Extract shared frontend helpers and hooks for query invalidation, error message formatting, account-type badge styling, and toast timers; replace manual mutation state tracking in triage settings with TanStack Query's built-in mutation state; and tighten the prop boundary between the transaction ledger, transaction list, and filter bar.

## User Stories

1. As a frontend engineer, I want a single shared helper for invalidating account-related queries (matching the existing transaction invalidation helper), so that adding a new account-dependent query key only requires updating one place.
2. As a user creating, editing, reconciling, or merging an account, I want all related views (accounts list, dashboard, transactions) to refresh consistently, so that balances and account labels never go stale.
3. As a frontend engineer, I want a single shared `getErrorMessage(err, fallback)` utility used across all views and dialogs, so that error extraction logic is never duplicated with subtle edge-case differences.
4. As a user encountering a failed save, import, or triage action, I want clear, consistent error messages displayed in the UI, so that I understand what went wrong.
5. As a frontend engineer, I want a shared account-type badge styling helper for credit card vs. wallet badges, so that visual styling stays consistent across manual import, transaction inspector, and accounts views.
6. As a frontend engineer, I want a reusable auto-dismissing toast timer hook, so that `useRef` timeout setup and unmount cleanup are not duplicated across views.
7. As a user seeing temporary confirmation toasts (such as clipboard copy or account updates), I want toasts to auto-dismiss cleanly and reset their timer when triggered again, so that feedback never vanishes prematurely.
8. As a frontend engineer, I want the triage rules settings tab to use TanStack Query's `isPending`, `variables`, and `error` properties instead of a manual `actionState` object tracking `pendingPolicyId`, `promotingEmailId`, and error strings, so that mutation state cannot get stuck or out of sync.
9. As a user updating a learned sender policy or promoting an ignored email, I want only the targeted row to show a loading indicator and any failure to surface cleanly, so that I can continue working with other rows.
10. As a frontend engineer, I want the transaction list's 35+ prop clump reduced by co-locating filter bar composition or passing a minimal, well-typed interface, so that adding a filter or bulk action does not require threading props through multiple layers.

## Implementation Decisions

- **Account query invalidation helper:** Create a shared `invalidateAccountRelatedQueries(queryClient)` helper alongside the existing transaction invalidation helper, and call it from both the accounts view and the account form dialog.
- **Shared error formatting:** Promote `getErrorMessage(err: unknown, fallback: string): string` into a shared utility module and replace all inline `err instanceof Error ? err.message : fallback` checks across views and dialogs.
- **Account-type badge helper:** Extract a small presentation helper (or shared badge component) mapping account type (`credit_card`, `wallet`, etc.) to badge classes and labels, replacing duplicated ternaries in manual import and transaction inspector.
- **Toast timer hook:** Extract a small `useTemporaryMessage` / `useToastTimer` hook encapsulating timeout creation, replacement, and unmount cleanup, used by manual import and accounts views.
- **TanStack Query mutation state:** Remove manual `actionState` pending-ID and error bookkeeping in the triage rules tab in favor of each `useMutation`'s `isPending`, `variables`, and `error` state.
- **Transaction list prop boundary:** Render the filter bar as a composed slot/child from the transactions view (or pass a single cohesive filter/selection controller) so `TransactionList` no longer accepts and re-forwards 35+ individual props.

## Testing Decisions

- **What makes a good test:** Test pure utility functions against edge cases (Error instances, strings, null/undefined, unknown objects for `getErrorMessage`; account type mappings) without testing React internals.
- **Modules to test:** Shared error formatting helper, account-type badge mapping helper, and account query invalidation key list.
- **Prior art:** Follow the existing pure TypeScript unit tests in `lib/format.test.ts` and `lib/manual-import.test.ts`, plus full TypeScript and Next.js build verification.

## Out of Scope

- Replacing the toast UI library or changing toast visual design.
- Modifying backend API error response formats.
- Decomposing the larger page/dialog monoliths (covered in the UI monolith decomposition spec).

## Further Notes

- Check if any other dialogs or tabs repeat the same 5-key account invalidation list or error-formatting ternary while sweeping the codebase, and migrate them in the same pass.
