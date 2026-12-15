---
title: Magic enrichment can drop a tag created while a transaction form is open
date: 2026-11-25
last_updated: 2026-12-01
category: ui-bugs
module: Transactions
problem_type: ui_bug
component: frontend
symptoms:
  - A tag created from Transaction details or Combine can disappear from the selection after Magic returns, even though it remains in the shared tag library.
root_cause: concurrency
resolution_type: code_fix
severity: medium
tags: [transactions, tags, magic-enrichment, async-state, race-condition]
---

# Magic enrichment can drop a tag created while a transaction form is open

## Problem

Inline tag creation and Magic enrichment could overlap in Transaction details and Combine. If Magic later applied a tag change calculated from an older form state, the new tag could disappear from the transaction draft. The library creation had already succeeded.

## Symptoms

- The new tag appears in the picker, then disappears from the selected tags when Magic applies its suggestions.
- The tag still exists in the shared library and can be selected again.

## What Didn't Work

The initial pending-state guard covered Save and Combine. It protected the submitted payload but left Magic available while the create request was in flight. Disabling the picker during enrichment only covered the opposite start order.

## Solution

- Centralize the concurrency guard in `canStartMagicEnrich` (defined in [transaction-draft-magic.ts](../../../lib/transaction-draft-magic.ts), re-exported from [transaction-draft.ts](../../../lib/transaction-draft.ts)) and [use-transaction-draft.ts](../../../hooks/use-transaction-draft.ts) (`useTransactionDraft`). Both [Transaction details](../../../components/transactions/transaction-inspector-form.tsx) and [Combine](../../../components/transactions/manual-merge-dialog.tsx) disable the Magic button while `tagCreatePending` is true (in the inspector via `saveDisabled` passed as `extraDisabled`), and `useTransactionDraft`'s `runMagicEnrich` returns early via `canStartMagicEnrich`. Keep the tag picker inert while enrichment is running (currently via both the form's `inert` attribute and a `disabled` prop on the picker while enrichment or save is busy).
- In `TagMultiSelect`, the mutation-level callbacks maintain the shared tag cache. The per-call callbacks select the returned ID and release the initiating form's pending state. This keeps the library update independent of the form session. See [tag picker](../../../components/tags/tag-multi-select.tsx).

## Why This Works

When Magic enrichment completes, `useTransactionDraft` dispatches `"magic_apply"` to `transactionDraftReducer`, which merges suggestions into the reducer's latest `selectedTagIds` via `mergeEnrichedPreviewTags` (defined in `lib/transaction-draft-magic.ts`, re-exported from `lib/transaction-draft.ts`). Guarding both start orders (`canStartMagicEnrich` blocks Magic while `tagCreatePending` is true; disabling/inerting the picker blocks new tag creation while `isEnriching` is true) prevents overlapping mutations from racing. See [transaction-draft-magic.ts](../../../lib/transaction-draft-magic.ts) and [transaction-draft.test.ts](../../../lib/transaction-draft.test.ts).

## Prevention

When an async form action replaces a field using values captured at the start, check which other pending actions can still update that field. Guard both start orders or merge the result into the latest draft when the result arrives.

To check this interaction in both forms, delay the tag-create response, close just the picker, and verify Magic stays unavailable. Release the response, run Magic with a different tag suggestion, and verify the newly created tag remains selected. Reverse the order and verify the picker is disabled until Magic finishes.
