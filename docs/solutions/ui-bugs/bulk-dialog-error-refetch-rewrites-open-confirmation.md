---
title: "Bulk-delete confirmation rewrites itself after a failed delete"
date: 2026-12-15
category: ui-bugs
module: Categories & Tags
problem_type: ui_bug
component: frontend
symptoms:
  - "A failed bulk delete can look successful: the error-path refetch empties the live-derived target list, close-on-empty closes the dialog, and the error alert unmounts with it"
  - "Retrying after an error can delete fewer items than confirmed, or reassign them to a replacement the user did not choose (silent fallback to Other)"
  - "The open confirmation's item names, counts, and replacement options change underneath the user after a failed submit"
root_cause: async_timing
resolution_type: code_fix
severity: medium
framework_version: "@base-ui/react 1.9.0, Next.js 16.5.1"
tags: [bulk-delete, dialog, react-query, invalidation, confirmation, controlled-state]
---

# Bulk-delete confirmation rewrites itself after a failed delete

## Problem

The bulk-delete confirmation dialogs for categories and tags derived their target items, impact counts, and replacement options from the live categories/tags query on every render, while the mutation's `onError` handler invalidated that same query. A failed delete therefore triggered a refetch that rewrote the still-open dialog: items could drop out, the replacement could silently fall back to `Other`, or close-on-empty could close the dialog and unmount its own error alert — presenting exactly like success and letting a retry act on a different set or destination than the user confirmed. Found by adversarial code review and confirmed by an independent validator; multi-tab incidence was not measured, but the code permitted the cascade on any failed delete followed by a refetch that changed the lists.

## Symptoms

- A failed bulk delete can look successful: the error-path refetch empties the live-derived target list, close-on-empty closes the dialog, and the error alert unmounts with it
- Retrying after an error can delete fewer items than confirmed, or reassign them to a replacement the user did not choose (silent fallback to Other)
- The open confirmation's item names, counts, and replacement options change underneath the user after a failed submit

## What Didn't Work

- Deriving dialog contents live from the query prop (`selectSelectedTransactions(categories, selectedIds)` on every render in `BulkDeleteCategoriesDialog`/`BulkDeleteTagsDialog`): this was deliberate live reconciliation, so externally deleted items would drop out of the list — but it also meant the mutation's own error-path invalidation rewrote the confirmation. Any fix that only hides symptoms (for example keeping live derivation but changing copy) leaves the retry-destination hazard intact.
- `onError` invalidation alone (to refresh recovery state after a 400/404, per the bulk-delete design): correct for the page behind the dialog, destructive for the dialog itself when the dialog re-derives from the invalidated query. The invalidation is not the bug; deriving confirmed intent from its result is.

## Solution

Freeze what the user confirmed at dialog open, and do not let the empty-state closer fire while the outcome is unresolved (`components/categories/bulk-delete-dialogs.tsx`, `BulkDeleteCategoriesDialog` and `BulkDeleteTagsDialog`):

```tsx
const [snapshot] = useState(() =>
  selectSelectedTransactions(categories, selectedIds)
)
const [frozenOptions] = useState<SelectOption[]>(() =>
  buildBulkCategoryReplacementOptions(categories, selectedIds)
)
```

- Names, impact totals, and the submitted ids all come from `snapshot`; replacement options come from `frozenOptions`, so an externally deleted replacement surfaces as a server validation error the user sees, not a silent substitution.
- `useCloseWhenEmpty` now delegates to the pure `shouldCloseBulkDialog` helper in `lib/taxonomy-list.ts` (`itemCount === 0 && !isPending && !hasError`), so the dialog cannot close itself out from under a pending mutation or an unread error. The helper is unit-tested in `lib/taxonomy-list.test.ts`.

Freezing at open does not reverse live reconciliation where it belongs: the page behind the dialog still reconciles selection against live query data. It only stops the open confirmation — whose contents the user is about to act on — from being rewritten by its own error handling.

## Why This Works

A confirmation dialog is a record of confirmed intent, not a live view. Once the user has seen a specific item list and destination, later refetches may inform the page, but they must not retroactively change what will be submitted or hide the outcome of the attempt. Freezing the snapshot at open makes submit and retry act on exactly the confirmed set; suppressing close-on-empty while pending or in error keeps the outcome (success alert or inline error) attached to the dialog that produced it. The server remains the authority: a frozen id that no longer exists fails atomically with a visible error, which is truthful, instead of a silent partial success against a different set.

## Prevention

- When a mutation's `onError` (or any settlement path) invalidates a query, check whether any open dialog derives its contents from that query. If it does, snapshot the confirmed targets/options at open and submit the snapshot; never re-derive them from the invalidated query while the dialog is open.
- Guard auto-close effects (close-on-empty and similar) with pending and error state, ideally as a pure helper (`shouldCloseBulkDialog` in `lib/taxonomy-list.ts`) with table tests for empty/pending/error combinations.
- When reviewing controlled Dialog/Popover/Select changes, trace state across the full cycle open -> pending -> error -> invalidate/refetch -> retry, not only open -> close -> reopen.
- Boundary case: editable drafts are the opposite — merge an async result into the latest draft (see [magic-enrichment-drops-pending-tag-selection.md](./magic-enrichment-drops-pending-tag-selection.md)). Drafts merge latest; confirmed destructive intent freezes at open.
- Still missing (needs a DOM/component harness this repo does not have): an automated test that holds a bulk-delete dialog open through pending -> error -> refetch and asserts the target list, replacement, and error alert survive until the user acts. Until such a harness exists, verify this cycle manually in a browser.

## Related Issues

- [base-ui-dialog-content-key-remount-sticks-open.md](./base-ui-dialog-content-key-remount-sticks-open.md) — sibling: a bulk/merge dialog corrupted by derived empty state mid-lifecycle (remount on close vs refetch-while-open here).
- [transaction-discard-prompt-reopens-after-navigation.md](./transaction-discard-prompt-reopens-after-navigation.md) — controlled confirmation whose meaning drifts from mutable external state; both fixes pin confirmed intent at action time.
- [popover-open-state-reopens-after-disabled-toggle.md](./popover-open-state-reopens-after-disabled-toggle.md) — masking visibility instead of pinning underlying state resurfaces or vanishes incorrectly.
- [magic-enrichment-drops-pending-tag-selection.md](./magic-enrichment-drops-pending-tag-selection.md) — contrasting boundary: drafts merge the latest async result; confirmed destructive intent must not.
- [base-ui-select-items-label-resolution.md](./base-ui-select-items-label-resolution.md) — the replacement Select's fallback-entry remedy preserves the displayed label, not the confirmed destination; insufficient inside a confirmation dialog.
