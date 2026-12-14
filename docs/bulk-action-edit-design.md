# Bulk Action Edit for Transactions — Design

This design removes the single-row editing bottleneck on the Transactions page by adding an atomic **Bulk edit** dialog to `TransactionListBulkBar` (supporting **Account**, **Category**, **Tags**, and an optional **Mark selected as reviewed** flag), relaxing **Duplicate merge** and **Combine** to accept same-currency expenses across different accounts with explicit surviving-account selection, and surfacing **Provisional account** status in account pickers along with a non-blocking nudge to `/accounts` whenever a bulk edit or merge leaves a provisional account empty. Every edit runs inside a single all-or-nothing database transaction with per-field dirty tracking, upfront mixed-kind validation, a pre-save change summary inside the dialog, and a plain success toast on completion.

---

## Terms

| Term | Definition | Avoid |
| --- | --- | --- |
| **Bulk edit** | A single batch update applied to one or more selected transactions from the transaction list toolbar. | mass update, batch form |
| **Duplicate merge** | Merging exactly two expense transactions that represent the same charge into one surviving transaction without summing their amounts. | dedupe, collapse |
| **Combine** | Consolidating two or more expense transactions into one transaction whose amount is the sum of the selected rows. | group, sum merge |
| **Provisional account** | An unconfirmed account created automatically during email admission when an extracted payment hint matches no existing account. | temp account, auto account |

---

## Why

Reviewing transactions one by one becomes tedious when the LLM either creates a new **Provisional account** or associates an extracted email with the wrong account. Today, merging two duplicate transactions whose accounts disagree forces a multi-step detour: open one transaction in the inspector drawer, change its account to match, save, close the drawer, re-select both rows, open the Merge dropdown, and finally run Duplicate merge. Beyond duplicate and combine workflows, multiple transactions frequently need the same Category, Tags, or Account applied together without clicking through each row individually.

---

## Locked decisions

### 1. Scope: Build Bulk edit AND allow Duplicate merge & Combine across different accounts

**Decision:** Build **Bulk edit** and relax both **Duplicate merge** and **Combine** so same-currency expense transactions can be merged or combined even when their `account_id` values differ, with the surviving account chosen explicitly in the merge dialog.

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Build Bulk edit AND allow Duplicate merge & Combine across different accounts (same currency still required; surviving account chosen explicitly in the merge dialog)** | **good** | **good** | **mixed** | **good** |
| B. Build Bulk edit only and keep Merge/Combine same-account only (rely on Bulk edit to align accounts before merging) | mixed | good | good | good |
| C. Build Bulk edit and relax Duplicate merge only, keeping Combine restricted to matching accounts | mixed | mixed | good | good |

- **Why A won and what it trades off:** Option A eliminates the exact multi-step detour where two duplicate emails (or combinable charges) land on different accounts (often one real account and one wrong or provisional account), while Bulk edit handles shared-attribute updates across groups of rows. Its weakest axis is **risk**: allowing cross-account merges could merge two genuinely separate cards by mistake if the dialog does not make the account mismatch unmistakable, and merges are hard to undo once rows are absorbed.
- **Why B lost:** Keeping the same-account guard still forces a separate Bulk edit step before merging two mismatched duplicates.
- **Why C lost:** Relaxing Duplicate merge while keeping Combine strict creates inconsistent merge eligibility rules even though `CombineTransactionsBody` already renders an Account picker.

**Implementation requirements:**
- Update `getMergeEligibility` in `lib/transaction-merge.ts` to require matching `currency` (still expenses only; still equal `amount_minor` and exactly 2 rows for duplicate merge) without rejecting mismatched `account_id`.
- Update `DuplicateMergeTransactions` and `loadValidatedCombineSources` in `internal/domain/transactions_mutations.go` to drop the `!nullableStringEqual(account_id)` conflict error while preserving the same-currency, expense-only, and equal-amount (duplicate) checks.

---

### 2. Editable fields in Bulk edit: Account, Category, and Tags

**Decision:** Bulk edit supports **Account**, **Category**, and **Tags** (excluding **Note** and **Remark**).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Account — assign selected transactions to an account or clear to Unassigned where allowed** | **good** | **good** | **mixed** | **good** |
| **B. Category — set a single category across all selected transactions** | **good** | **good** | **good** | **good** |
| **C. Tags — modify tags across selected transactions** | **good** | **good** | **mixed** | **good** |
| D. Note & Remark — overwrite note and/or merchant remark text across selected transactions | mixed | good | poor | good |

- **Why A + B + C won and what they trade off:** Account, Category, and Tags cover every shared-attribute review case while keeping the Bulk edit form compact. Their weakest axis is **risk** on Account and Tags: reassigning accounts shifts live account balances, and bulk tag edits can overwrite existing per-row tags if not carefully guarded (addressed in Decisions 4, 7, and 9).
- **Why D lost:** Bulk-overwriting Remark or Note carries a high risk of clobbering distinct merchant descriptions and per-transaction notes across heterogeneous rows.

**Implementation requirements:**
- Add a dedicated bulk-update backend endpoint, `POST /api/transactions/bulk-edit` (or `PATCH /api/transactions/bulk`), backed by a new domain function `BulkUpdateTransactions(gdb *gorm.DB, input BulkUpdateTransactionsInput)` in `internal/domain/transactions_mutations.go`.
- Use presence flags (`HasAccountID`, `HasCategory`, `HasTags`) via raw JSON key detection (matching the pattern in `app/api/transactions/merge/route.go`) so omitted fields remain untouched in SQL.
- When any field (`account_id`, `category`, or `tags`) changes on a Gmail-sourced transaction (`source_type == "gmail"`), set `manual_override = 1` and update `updated_at_utc`, matching `UpdateTransaction`.
- Reject a request with `ValidationError` if `transactionIds` is empty or if no fields (and not `markReviewed`) were requested.

---

### 3. Entry point and UI shape: Single "Edit" button opening a centered Bulk edit dialog

**Decision:** Add a single **Edit** button to `TransactionListBulkBar` that opens a centered **Bulk edit** modal dialog (`Dialog`, matching `ManualMergeDialog` and `TransferFormDialog`), where untouched fields stay **"No change"** and all chosen fields save atomically in one request.

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Single "Edit" button opening a Bulk edit dialog — centered modal where untouched fields stay "No change" and all chosen fields save atomically in one click** | **mixed** | **good** | **good** | **good** |
| B. Inline quick-action popovers directly on the bulk bar — dedicated Account, Category, and Tags buttons for fast 2-click single-field edits without a modal | good | mixed | mixed | good |
| C. Single "Edit" button opening a right-hand slide-over drawer — reuses `DetailDrawerContent` for atomic multi-field edits with more room for tag controls and selection summary | mixed | good | good | good |
| D. Hybrid — inline quick-pickers on the bulk bar for single fields plus a full "Edit" dialog for multi-field updates | mixed | poor | mixed | good |

- **Why A won and what it trades off:** A centered modal matches existing multi-row actions (`ManualMergeDialog`, `TransferFormDialog`), keeps `TransactionListBulkBar` uncrowded (it already holds selection count, Mark reviewed, Mark as transfer, Merge, and Delete in one pill toolbar), and executes multi-field updates in one atomic API call. Its weakest axis is **user experience**: fixing a single field takes open → pick → Apply rather than 2 clicks in an inline popover.
- **Why B lost:** Three separate toolbar buttons crowd the pill bar on medium/small viewports, split multi-field edits into separate round-trips, cramp `TagMultiSelect` in a narrow popover, and risk accidental instant-apply misclicks.
- **Why C lost:** `TransactionInspectorDrawer` is still a modal overlay that blocks list interaction; keeping Bulk edit as a centered dialog preserves a clear distinction between single-row inspection (drawer) and multi-row mutations (dialog).
- **Why D lost:** Duplicates controls and state for the same fields and increases toolbar density.

**Implementation requirements:**
- Place the **Edit** button in `TransactionListBulkBar` (`components/transactions/transaction-list-bulk-bar.tsx`) enabled whenever `selectedTransactions.length >= 1` and eligibility passes (Decision 5), with a tooltip explaining why if disabled.
- Build `BulkEditTransactionsDialog` mounted in `TransactionLedgerDialogs` (`components/transactions/transaction-ledger-dialogs.tsx`) using the shared `Dialog` shell (`max-h-[85vh]`, header, scrollable body, sticky footer with Cancel + Apply).

---

### 4. Bulk Tag semantics: Replace-all pre-filled with the combined union of tags from each selected transaction

**Decision:** Bulk Tag editing uses **replace-all** semantics (every selected transaction receives the resulting tag set when Tags is applied), with the `TagMultiSelect` picker **pre-filled by default with the combined union of all tags currently attached to the selected transactions** (and supporting inline tag creation via `tag_names`, matching `CombineTransactionsBody`).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| A. Mode selector on Tags: No change / Add tags / Remove tags / Replace all tags — reuses `TagMultiSelect` | good | good | mixed | good |
| B. Two separate pickers: Add tags and Remove tags (can add and remove in one save, with no Replace mode) | mixed | good | good | good |
| C. Add tags only, plus a separate "Clear all tags" action | mixed | good | mixed | good |
| **D (refined). Replace all tags, pre-filled by default with the combined union of tags from each selected transaction** | **poor** *(unrefined D; mitigated by union default + Decision 7 dirty-tracking)* | **good** | **poor** *(unrefined D; mitigated by union default + Decision 7 dirty-tracking)* | **good** |

- **Why refined Option D won and what it trades off:** The user explicitly chose Option D refined with the union default: seeing all tags currently present across the selection in a single familiar `TagMultiSelect` lets you add a tag to the whole batch, click `×` on a mistaken tag to remove it from the whole batch, or unify partially tagged rows without switching modes or managing multiple pickers. Its weakest axis remains **risk**: because saving Tags writes the exact shown set to every selected row, editing Tags on a selection with heterogeneous per-row tags will normalize all rows to that shared set (mitigated by Decision 7's dirty tracking so untouched Tags never overwrite rows when you only edit Account or Category).
- **Why A lost:** A four-state mode selector adds extra UI chrome and mental overhead compared to directly editing the combined tag list.
- **Why B lost:** Two vertical tag pickers bloat the modal and cannot normalize heterogeneous tags into one set in a single action.
- **Why C lost:** Cannot remove a single mistaken tag across a batch without clearing all tags first.

**Implementation requirements:**
- When `BulkEditTransactionsDialog` opens for a selection, compute the deduplicated union of `tx.tags` across `selectedTransactions` (preserving deterministic order) as the initial `selectedTagIds`.
- Reuse `TagMultiSelect` with `draftTagNames` support so newly typed tags resolve through `resolveAndReplaceTransactionTags` on save (one shared resolution pass across the batch so a newly created tag is inserted once and linked to all selected transactions).
- When Tags is applied (`HasTags == true`), replace every selected transaction's rows in `transaction_tags` with the resolved `tag_ids` + `tag_names` (an empty list clears all tags on every selected row).

---

### 5. Mixed transaction kinds (transfers and income): Strict all-or-nothing with per-field guards

**Decision:** Enforce strict all-or-nothing eligibility with per-field guards:
- If **any** selected transaction has `kind === "transfer"`, disable **Edit** on `TransactionListBulkBar` (matching `Mark as transfer` and `Merge`) with an explanatory tooltip (`"Bulk edit is unavailable when transfers are selected."`).
- If the selection includes any `income` transaction (and no transfers), allow opening Bulk edit: **Category** and **Tags** work normally; **Account** hides the `Unassigned` option and only allows accounts whose `currency` matches the shared currency of all selected `income` rows. If selected `income` rows have mixed currencies, disable the Account selector inside the dialog with an inline reason (`"Selected income transactions use different currencies."`).
- Enforce the exact same validation in Go inside `BulkUpdateTransactions` inside a single DB transaction (rejecting the entire request with `ConflictError` or `ValidationError` rather than partially updating rows).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Strict all-or-nothing with per-field guards — disable Bulk edit if any transfer is selected; for selections with income rows, allow Category and Tags, hide Unassigned, and allow Account only when target account currency matches all selected income rows** | **mixed** | **good** | **good** | **good** |
| B. Skip ineligible rows with an upfront preview — allow opening Bulk edit on mixed selections, explicitly state how many transfers or currency-mismatched income rows will be skipped before Apply, and report updated vs skipped counts | good | mixed | mixed | good |
| C. Expenses only — disable Bulk edit whenever any transfer or income row is in the selection | poor | good | good | good |

- **Why A won and what it trades off:** Matches how `TransactionListBulkBar` already guards `Mark as transfer` and `Merge`, guarantees atomic all-or-nothing database writes where every selected row gets the exact update requested, and still supports bulk categorizing, tagging, and same-currency account reassignment on income rows. Its weakest axis is **user experience**: if "Select all on page" captures one transfer row, you must uncheck that transfer before clicking Edit.
- **Why B lost:** Partial-apply semantics add branching to both preview UI and API responses and risk a user overlooking a "skipped" notice and assuming a transfer was updated.
- **Why C lost:** Unnecessarily blocks bulk-editing Category, Tags, and same-currency Accounts on income rows.

---

### 6. Surviving account selection in cross-account Duplicate merge and Combine

**Decision:** Show an unmistakable account-mismatch notice in both **Duplicate merge** and **Combine** whenever selected transactions have different `account_id` values, and allow choosing the surviving account directly in both dialogs:
- **Duplicate merge (`ManualMergeDialog` in `duplicate` mode):** Add an **Account** selector below `DuplicateTransactionPicker` (either always shown or shown whenever accounts differ—showing it with a clear mismatch banner whenever accounts differ, synced automatically to the picked `keepId` row's account whenever you switch the kept transaction, and overridable to either row's account or any other account including Unassigned). Update `POST /api/transactions/merge` (`mode: "duplicate"`) to accept optional `account_id` (with `HasAccountID` detection) and apply it to `keepTx` during `DuplicateMergeTransactions` (setting `manual_override = 1` when the account changes on a Gmail row).
- **Combine (`ManualMergeDialog` in `combine` mode):** Keep the existing Account picker in `CombineTransactionsBody`, show an account-mismatch banner when selected rows have different accounts, and pre-fill the Account field by preferring a **confirmed** account over **provisional** or **unassigned** accounts whenever exactly one confirmed account is present among the selected rows (falling back to the primary transaction's account otherwise, with the mismatch banner prompting verification).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Show an account-mismatch notice in both dialogs and let you pick the surviving account — Duplicate merge adds an Account field synced to the kept row by default (and overridable to either row's account or any other account); Combine pre-fills a confirmed account over provisional/unassigned when unambiguous** | **good** | **good** | **mixed** | **good** |
| B. Duplicate merge always inherits the kept row's account (no extra Account selector); Combine uses its existing Account field | mixed | good | good | good |
| C. Require an explicit manual account pick with no default whenever accounts differ in either Duplicate merge or Combine | mixed | good | good | good |

- **Why A won and what it trades off:** Handles every real mismatch case in one dialog—whether the kept row already has the right account, the dropped row has the right account while the kept row has the better remark, or both landed on wrong/provisional accounts—without forcing extra clicks when the kept row's account is already correct. Its weakest axis is **risk**: pre-filling an account means a rushed click could accept the wrong account if the mismatch banner is not visually prominent, and merges are hard to reverse.
- **Why B lost:** Fails when the duplicate with the better remark/category has the wrong account, or when neither duplicate has the right account, forcing a post-merge edit.
- **Why C lost:** Adds a mandatory extra click even when picking the card-charge duplicate already gives the right account.

---

### 7. Dirty tracking & untouched-field separation (including pre-filled Tags union)

**Decision:** Track dirty state per field inside the Bulk edit dialog and provide a one-click **"Apply these tags to all N transactions"** toggle when selected rows currently have differing tag sets:
- **Account** and **Category** start in a **"No change"** sentinel state. Below or inside the control, show context for the current selection (e.g., `"Keep current (Food)"` when all selected rows share one value, or `"Keep current (Mixed · 3 accounts)"` when they disagree). Selecting any concrete option—including `Unassigned` for Account (when allowed)—marks that field dirty; re-selecting `"No change"` clears its dirty state.
- **Tags** initializes with the combined union of tags across the selected rows (Decision 4) in an **untouched** state. If the user only edits Account or Category and clicks Apply, Tags is NOT sent and every row keeps its own existing tags.
- As soon as the user adds or removes a tag in `TagMultiSelect`, Tags automatically becomes **dirty** (active) and will write the resulting tag set to all selected rows.
- When the selected rows do not all already share the exact same tag set (i.e. some tags in the union are only on a subset of rows), display a clear inline note and one-click toggle/checkbox (**"Apply these tags to all N transactions"**) so the user can intentionally sync the pre-filled union across all selected rows without having to remove and re-add a tag. Also allow reverting Tags back to untouched ("Reset tags to no change").
- Disable the **Apply** button until at least one change is active (Account dirty, Category dirty, Tags dirty, or "Mark selected as reviewed" checked).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Dirty-tracked fields + explicit "Apply these tags to all N" toggle when rows differ — Account and Category start as "No change" (showing the shared value or "Mixed"); Tags shows the pre-filled union as untouched until you edit it OR click a one-click "Sync union to all" toggle** | **good** | **good** | **good** | **good** |
| B. Explicit opt-in checkbox beside every field ("Update account", "Update category", "Update tags") — auto-checks when you edit a field, and lets you check "Update tags" manually to apply the pre-filled union as-is | mixed | good | good | good |
| C. Always write the pre-filled Tags union whenever Bulk edit is saved — Account and Category still default to "No change", while Tags always normalizes every selected row to the shown set | good | mixed | poor | good |

- **Why A won:** Best or tied on every axis here with no recurring cost—prevents silent tag cross-contamination when you only meant to change Account or Category, avoids cluttering the form with three permanent checkboxes, and still supports one-click syncing of partially shared tags.
- **Why B lost:** Adds visual noise with three extra checkboxes on every open, even when Account and Category already have a clean "No change" sentinel state.
- **Why C lost:** Carries a high risk of silently copying tags from one row onto every other row whenever the user only intended to fix Account or Category.

---

### 8. Review status (`reviewed`) on Bulk edit: Optional checkbox, unchecked by default

**Decision:** Include an optional **"Mark selected as reviewed"** checkbox inside the Bulk edit dialog, **unchecked by default**, shown whenever at least one selected transaction has `reviewed === 0`. Leaving it unchecked preserves each row's existing `reviewed` value; checking it sets `reviewed = 1` on all selected rows in the same atomic transaction (and is itself a valid sole change if the user checks it).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Optional "Mark selected as reviewed" checkbox in the dialog, unchecked by default (shown whenever any selected row is unreviewed)** | **mixed** | **good** | **good** | **good** |
| B. Optional "Mark selected as reviewed" checkbox in the dialog, checked by default (matches single-edit save, but can be unchecked for pass-1 cleanup) | good | good | mixed | good |
| C. Never change `reviewed` during Bulk edit — keep editing separate from the existing "Mark reviewed" button on the bulk bar | mixed | good | good | good |
| D. Always set `reviewed = 1` on Bulk edit, matching single-transaction edits unconditionally | mixed | good | poor | good |

- **Why A won and what it trades off:** Because `reviewed = 1` cannot currently be reversed in the UI (`app/api/transactions/review/route.go` is strictly one-way), defaulting the checkbox to unchecked prevents rows from vanishing out of the Unreviewed filter during pass-1 account/tag cleanup, while still enabling a single-save edit-and-review flow when finishing a batch. Its weakest axis is **user experience**: users who usually want bulk edits to mark rows reviewed must click the checkbox each time.
- **Why B lost:** Forgetting to uncheck the box mid-cleanup hides rows from the Unreviewed queue with no UI way to unreview them.
- **Why C lost:** Always forces a second step when you want to edit and mark reviewed together (especially since Decision 9 / Routine Choice clears selection on save).
- **Why D lost:** Removes any way to do pass-1 bulk cleanup without permanently marking rows reviewed.

---

### 9. Confirmation and recovery: Pre-save change summary + plain success toast (no undo)

**Decision:** Show a concise live **pre-save change summary** inside the Bulk edit dialog before Apply (listing the exact row count and which fields will change, e.g., *"Will update 8 transactions: Account → BCA Visa, Tags → replace with 2 tags, Mark reviewed"*), and show a plain **success toast** via `useToastManager` after saving (e.g., *"Updated 8 transactions"*), without implementing a bulk-undo snapshot mechanism.

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| A. Pre-save change summary inside the dialog + 12-second Undo toast — restores each row's previous Account, Category, Tags, and reviewed state | good | mixed | good | good |
| **B. Pre-save change summary inside the dialog + plain success toast (no undo) — clearly previews the changes before Apply and confirms "Updated N transactions" afterward** | **good** | **good** | **mixed** | **good** |
| C. Pre-save change summary inside the dialog + silent refresh (no toast) — matches Mark reviewed and Merge today | mixed | good | mixed | good |

- **Why B won and what it trades off:** Gives explicit pre-save visibility into what will be overwritten and clear post-save feedback even when edited rows drop out of the current filtered view (e.g., moving rows off a filtered account), while keeping backend and client state simple without snapshot/conflict-handling machinery. Its weakest axis is **risk**: an accidental bulk tag replacement or account move across many rows cannot be automatically undone and must be corrected manually.
- **Why A lost:** Capturing and restoring per-row before-snapshots across concurrent edits/deletions adds backend endpoint and frontend state complexity that isn't needed alongside the upfront change summary.
- **Why C lost:** A silent refresh gives poor confirmation when rows disappear from an active account, category, tag, or unreviewed filter.

---

### 10. Provisional accounts in pickers and emptied-account nudge

**Decision:**
1. Extend `AccountOption` in `internal/domain/accounts.go` (`ListAccountOptions`) to include `Status string` (`"provisional" | "confirmed"`), regenerate TypeScript types (`bun run generate:types`), and update account pickers (Bulk edit, Duplicate merge, Combine, and transaction forms where shared) to **group Confirmed accounts first and Provisional accounts below with a clear "Provisional" badge/label**.
2. Return `emptiedProvisionalAccounts: { id: string; name: string }[]` (accounts with `status == "provisional"` whose `account_id` was touched by the mutation and now have 0 transactions and 0 reconciliations) from **Bulk edit**, **Duplicate merge**, and **Combine** responses.
3. Never auto-delete provisional accounts during transaction edits or merges. Instead, when `emptiedProvisionalAccounts` is non-empty, display a non-blocking toast/hint linking to `/accounts` (e.g., *"Provisional account 'BCA 1234' now has no transactions. Merge or remove it on Accounts."*), so the user can merge it into the real account and preserve its `account_identifiers` for future email matching.

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A. Add `status` to `AccountOption`, badge and group Provisional accounts below confirmed accounts in pickers, and show a non-blocking toast/hint linking to `/accounts` whenever a Bulk edit or Merge leaves a Provisional account with 0 transactions** | **good** | **good** | **good** | **good** |
| B. Add `status` and badge/group Provisional accounts in pickers, but do not surface any hint when a Provisional account becomes empty | mixed | good | good | good |
| C. Automatically delete any Provisional account left with 0 transactions after a Bulk edit or Merge | mixed | mixed | poor | good |

- **Why A won:** Best or tied on every axis here with negligible query cost—prevents accidentally assigning transactions to a Provisional account, powers Combine's confirmed-over-provisional default (Decision 6), and guides users to `/accounts` where `MergeAccounts` transfers `account_identifiers` so the LLM stops recreating the provisional account.
- **Why B lost:** Leaves users to remember on their own to visit `/accounts` and clean up or merge orphaned provisional accounts.
- **Why C lost:** Auto-deleting an emptied provisional account without merging discards its `account_identifiers` (causing the LLM to recreate it on the next sync) and couples transaction mutations to destructive account deletion.

---

## Routine choices

- **Selection lifecycle after Bulk edit:** Clear the row selection when Bulk edit succeeds (matching `Mark reviewed` and `Delete` in `components/transactions/transactions-view-hooks.ts`), immediately restoring the filter toolbar (`TransactionListDefaultToolbar`) without requiring a manual deselect click. Also clamp pagination safely if edited rows drop off the current filtered page (matching the `deleteTransactionsMutation` pattern in `useLedgerMutations`).

---

## Verified facts

- **`TransactionListBulkBar` (`components/transactions/transaction-list-bulk-bar.tsx`):** Replaces `TransactionListDefaultToolbar` whenever `selectedTransactions.length > 0`. Currently contains Select-all checkbox, `{n} selected` status counter, `Mark reviewed`, `Mark as transfer`, `Merge ▾` (`Duplicate merge`, `Combine transactions`), and `Delete`.
- **Selection scope (`components/transactions/transactions-view-hooks.ts`, `transactions-view.tsx`):** `useLedgerSelection` stores `selectedIds` in local React state and clears selection on filter change, date-range change, page change, `Mark reviewed`, and `Delete`. Shift+Click range selection works within the current page (`resolveRangeSelectionIds`).
- **Existing merge guards (`lib/transaction-merge.ts`, `internal/domain/transactions_mutations.go`):** Both `getMergeEligibility` on the client and `DuplicateMergeTransactions` / `loadValidatedCombineSources` on the server require `kind === "expense"`, matching `currency`, AND matching `account_id` (plus `selected.length === 2` and equal `amount_minor` for duplicate merge).
- **Duplicate merge API (`app/api/transactions/merge/route.go`):** `mode: "duplicate"` currently parses only `keepTransactionId` and `dropTransactionId`, whereas `mode: "combine"` already parses `account_id` with `HasAccountID` detection from `rawMap`.
- **Single-transaction mutation invariants (`internal/domain/transactions_mutations.go`):**
  - `transfer` rows are rejected by `UpdateTransaction` (`ConflictError: "Open the transfer editor to change this transfer."`).
  - `income` rows require a non-null `account_id` and require `receivingCurrency == current.Currency` unless a new `amount_minor` is provided (`ValidationError`).
  - `expense` rows may have `account_id = null` (`Unassigned`) and may be assigned to accounts with a different currency (foreign-currency expenses).
  - Updating a Gmail-sourced transaction sets `manual_override = 1`.
  - Tag resolution uses `resolveAndReplaceTransactionTags`, which case-insensitively matches `normalized_name` against `tags`, creates missing tags, validates `tag_ids`, and replaces rows in `transaction_tags`.
- **Review status (`app/api/transactions/review/route.go`):** Only `MarkTransactionsReviewed` (`reviewed = 1`) exists; there is no unreview endpoint or UI action.
- **Accounts and provisional cleanup (`internal/domain/accounts.go`, `internal/domain/accounts_matching.go`):**
  - `ListAccountOptions` currently selects only `id, name, type, currency` (no `status` column), so provisional accounts are indistinguishable from confirmed accounts in transaction pickers.
  - `MergeAccounts` moves transactions (`account_id` and `destination_account_id`) and copies `account_identifiers` into the target account before deleting the source account.
  - `DeleteAccount` refuses to delete accounts that still have income or transfer movements (`hasTypedAccountMovements`).
- **Toast infrastructure (`components/transactions/triage-undo-toast.tsx`, `components/ui/toast.tsx`):** The Transactions view already uses `useToastManager()` for non-blocking notifications with optional action buttons/links.
- **Query invalidation (`lib/api/transactions.ts`):** `invalidateTransactionRelatedQueries(queryClient)` invalidates `["transactions"]`, `["spending"]`, `["accounts"]`, `["categories"]`, and `["tags"]`—which should be called after Bulk edit (and already is after Merge/Combine/Delete).

---

## Risks

- **Accidental tag homogenization on heterogeneous selections:** Because Tags uses replace-all pre-filled with the union (Decision 4) and there is no Undo toast (Decision 9), removing or adding a tag on a selection of rows that have distinct per-row tags will overwrite every selected row with the exact edited tag set. *Mitigation:* Keep Tags strictly untouched until edited or explicitly toggled via "Apply these tags to all N transactions" (Decision 7), highlight when rows currently have differing tags, and spell out `"Tags → replace across N transactions (K tags)"` in the pre-save change summary before Apply.
- **Unintended cross-account duplicate merge:** Relaxing the same-account guard (Decision 1) makes it possible to merge two same-amount expenses that actually occurred on two different cards if the user clicks through quickly. *Mitigation:* Display a prominent account-mismatch banner inside both Duplicate merge and Combine dialogs whenever `account_id` differs, and show each row's account badge clearly on the duplicate radio cards and in the surviving Account selector (Decision 6).
- **Stale pagination after moving rows out of an active filter:** If a user filters by `Account = Provisional X` (or `Unreviewed`) and bulk-edits all rows on page 2, page 2 may become empty. *Mitigation:* Clamp the page after Bulk edit using the same `clampPage` logic used by `deleteTransactionsMutation` (and rely on `deriveEffectivePage` in `useLedgerQueryState`).
- **Foreign-currency expenses reassigned to a different-currency account:** Existing single-transaction `UpdateTransaction` permits expenses in a foreign currency on any account (`uncounted_foreign_count` tracks them on the Accounts page). Bulk edit follows the same rule for expenses while strictly enforcing currency equality for `income` rows (Decision 5).

---

## Deferred

- **Bulk editing Note and Remark:** Excluded from scope (Decision 2). Reopen if users repeatedly need to append a shared note or normalize merchant remarks across batches (would likely need append vs overwrite semantics for Note).
- **Timed Undo toast for Bulk edit:** Deferred in favor of a pre-save change summary and plain success toast (Decision 9). Reopen if accidental bulk tag overwrites or account reassignments prove frequent in practice.
- **Cross-page selection ("Select all N matching filter"):** Out of scope; selection remains scoped to the current page (25 rows). Reopen if users routinely need to bulk-edit >25 transactions at once.
- **Unreview action ("Mark unreviewed"):** Out of scope; `reviewed` remains one-way (`0 → 1`) as in the rest of the app.

---

## Open threads

None — all branches of the design tree were resolved with no remaining open discussion threads.
