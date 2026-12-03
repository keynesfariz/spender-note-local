---
title: Fix stale provisional account alert in sync toast
type: fix
date: 2026-12-03
execution: code
---

# Fix Stale Provisional Account Alert in Sync Toast

## Summary

Replace the sync toast's stale `latestRun.provisional_accounts_created` alert with a live count of remaining unreviewed provisional accounts (`status = 'provisional'`). Add `ProvisionalAccountCount` to `SyncStatusView` (alongside the existing live `PendingEmailCount` and `FailedEmailCount`), render it in `SyncToast` with accurate copy (`"N provisional account(s) need review"`), and invalidate `["sync-status"]` whenever an account is confirmed, updated, reconciled, merged, or deleted so the toast clears immediately once reviewed.

## Settled Decisions

- Keep automatic provisional account creation and historical `sync_runs.provisional_accounts_created` intact; drive the sync toast alert from the live global count of unreviewed provisional accounts across all runs.

## Implementation Units

### Unit 1: Expose live provisional account count in sync status

- **Files:** `internal/syncrunner/runner.go`, `lib/api/types.generated.ts` (regenerated via `cmd/gen-ts-types`)
- **Changes:** Add `ProvisionalAccountCount int64` (`json:"provisionalAccountCount"`) to `SyncStatusView` and populate it in `GetSyncStatus` with `SELECT COUNT(*) FROM accounts WHERE status = 'provisional'`. Regenerate TypeScript types so `SyncStatusView.provisionalAccountCount` is typed.
- **Tests:** Add a unit test in `internal/syncrunner/runner_test.go` verifying `GetSyncStatus` returns the live count of `provisional` accounts (ignoring `confirmed` accounts) and drops to `0` after confirmation/deletion. This seam catches SQL query/filtering bugs and serialization shape, but misses frontend cache invalidation.

### Unit 2: Render live provisional count in `SyncToast` and invalidate on account mutations

- **Files:** `components/sync/sync-toast.tsx`, `components/accounts/accounts-view.tsx`, `components/accounts/account-form-dialog.tsx`, `components/accounts/merge-account-dialog.tsx`, `components/accounts/reconcile-account-dialog.tsx`
- **Changes:** In `components/sync/sync-toast.tsx`, gate the alert on `(statusQuery.data?.provisionalAccountCount ?? 0) > 0` instead of `run.provisional_accounts_created`, and update the copy to `"${count} provisional ${count === 1 ? "account" : "accounts"} need review."` (with the existing `Review accounts` link). In the 4 account mutation surfaces (confirm, delete, edit/update, merge, reconcile), add `void queryClient.invalidateQueries({ queryKey: ["sync-status"] })` in `onSuccess`.
- **Tests:** Run typecheck/build (`npm run build` or `tsc --noEmit`) and verify that confirming/merging/reconciling/deleting the last provisional account immediately removes the alert from the sync toast without a page reload. Build catches type mismatches on `SyncStatusView`, while manual verification catches missed invalidation paths.
