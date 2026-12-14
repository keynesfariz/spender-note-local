---
title: Bulk Action Edit and Cross-Account Merge for Transactions - Plan
type: feat
date: 2026-12-14
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Bulk Action Edit and Cross-Account Merge for Transactions - Plan

## Goal Capsule

- **Objective:** Reviewers on `/transactions` can update Account, Category, Tags, and review status across a batch of transactions in one action, resolve mismatched-account duplicates or combined charges without a separate edit-save-close detour, and spot or clean up Provisional accounts without guessing.
- **Means:** Add an atomic bulk edit endpoint and centered modal dialog on `TransactionListBulkBar`, relax Duplicate merge and Combine to allow differing accounts on same-currency expenses with explicit surviving-account selection, and expose `AccountOption.status` for confirmed-first pickers and emptied-provisional nudges (KTD1, KTD2, KTD4).
- **Authority hierarchy:** Product Contract (`R1`–`R12` and Key Decisions) governs user-visible behavior; Planning Contract (`KTD1`–`KTD9`) governs implementation mechanism within those rules; `AGENTS.md` and `.fallowrc.json` govern repository verification and complexity/file-size gates.
- **Execution profile:** Single pull request (`U1` → `U2` → `U3` → `U4` & `U5` → `U6`), one atomic commit per unit, all verification gates passing locally before handoff.
- **Stop conditions:** Stop and escalate if `cmd/gen-ts-types` cannot represent `MergeTransactionResult` without breaking existing Go or TypeScript consumers, or if relaxing cross-account merge exposes an unexpected foreign-currency or reconciliation invariant in SQLite.
- **Completion owner:** Implementer executes `U1`–`U6`, verifies every row of the Verification Contract, and confirms Definition of Done.

---

## Product Contract

### Summary

This plan adds a centered **Bulk edit** dialog to the Transactions bulk toolbar for updating Account, Category, Tags, and optional review status across one or more selected transactions in one atomic save. It also relaxes **Duplicate merge** and **Combine** to accept same-currency expenses across different accounts with explicit surviving-account selection, and upgrades transaction account pickers to group and badge **Provisional accounts** while notifying the user when an edit or merge leaves a provisional account empty.

### Problem Frame

Reviewing extracted Gmail transactions one by one breaks down whenever the local LLM creates a **Provisional account** or assigns an email to the wrong account. Today, `getMergeEligibility` and the Go merge mutations reject both **Duplicate merge** and **Combine** when selected rows have different `account_id` values, forcing the reviewer to inspect one row, change its account, save, close the drawer, re-select both rows, and finally open the merge dialog. Separately, applying the same Category, Tags, or Account to several related transactions requires repeating single-row edits across each transaction.

### Key Decisions

- **Relax Duplicate merge and Combine across mismatched accounts alongside Bulk edit** — eliminates the multi-step edit-before-merge detour while keeping merge eligibility consistent across both modes (session-settled: user-approved — chosen over Bulk edit only or relaxing Duplicate merge only: keeps both merge workflows consistent and removes the detour in one pass). Governs R1, R6.
- **Limit Bulk edit fields to Account, Category, and Tags** — covers shared attributes without risking accidental overwrites of unique merchant remarks or notes (session-settled: user-approved — chosen over including Note and Remark: prevents clobbering distinct per-row text). Governs R2.
- **Open Bulk edit from one toolbar button into a centered modal dialog** — matches `ManualMergeDialog` and keeps `TransactionListBulkBar` uncrowded while saving all fields atomically (session-settled: user-approved — chosen over inline toolbar popovers, a side drawer, or a hybrid: avoids toolbar crowding and split round-trips). Governs R1, R2.
- **Replace all tags on save using a picker pre-filled with the combined tag union** — lets reviewers add, remove, or normalize batch tags in one familiar control without a four-mode switcher (session-settled: user-directed — chosen over an Add/Remove/Replace mode selector, separate Add/Remove pickers, or add-only: keeps tag editing direct while preserving visibility of existing tags). Governs R3.
- **Enforce strict all-or-nothing mixed-kind guards** — blocks transfers from Bulk edit and enforces income currency/non-null account rules atomically rather than skipping rows silently (session-settled: user-approved — chosen over skipping ineligible rows or limiting Bulk edit to expenses only: matches existing bulk bar guards while still supporting income edits). Governs R4.
- **Expose surviving-account selection and a mismatch banner in both Duplicate merge and Combine** — handles keeping either row's account or overriding to a third account in one dialog (session-settled: user-approved — chosen over inheriting the kept row's account with no picker or forcing a blank pick: removes post-merge fixes without adding mandatory clicks when the kept row is already right). Governs R6, R7, R8.
- **Dirty-track Bulk edit fields with an explicit union-sync toggle for differing tags** — prevents untouched fields from overwriting rows while allowing one-click tag unification (session-settled: user-approved — chosen over permanent per-field checkboxes or always writing the tag union: avoids silent cross-contamination without form clutter). Governs R3, R5.
- **Offer an optional Mark selected as reviewed checkbox unchecked by default** — prevents pass-1 cleanups from dropping rows out of the Unreviewed filter irreversibly while still supporting single-save sign-off (session-settled: user-approved — chosen over checked-by-default, never changing reviewed, or always marking reviewed: protects one-way review status). Governs R2.
- **Clear row selection after Bulk edit succeeds** — matches Mark reviewed and Delete and restores the filter toolbar immediately (session-settled: user-directed — chosen over keeping selection with a Clear button: avoids manual deselection after every save). Governs R9.
- **Preview changes in the dialog before saving and show a plain success toast without undo** — keeps bulk mutations transparent and simple without snapshot restore complexity (session-settled: user-directed — chosen over a 12-second undo toast or a silent refresh: confirms off-filter moves without undo state). Governs R5, R9.
- **Group and badge Provisional accounts below Confirmed accounts across transaction editing pickers and nudge to `/accounts` when emptied** — prevents accidental provisional picks and directs cleanup to `/accounts` merge where `account_identifiers` are preserved (session-settled: user-approved — chosen over no hint or auto-deleting emptied provisional accounts: preserves learned payment identifiers). Governs R10, R11, R12.

### Requirements

**Bulk edit**
- R1. `TransactionListBulkBar` exposes an **Edit** button whenever at least one row is selected, opening a centered **Bulk edit** modal dialog (`Dialog`) that commits all active changes in one atomic request.
- R2. Bulk edit supports changing **Account** (assign an account or clear to `Unassigned` where allowed), **Category**, **Tags**, and an optional **Mark selected as reviewed** checkbox (unchecked by default, rendered only when at least one selected row has `reviewed === 0`).
- R3. Opening Bulk edit pre-fills the Tags picker with the deduplicated union of tags currently on the selected rows in an untouched state; once edited—or when the user enables the one-click **"Apply these tags to all N transactions"** toggle shown whenever selected rows do not share identical tag sets—saving replaces every selected row's tags with the shown set (clearing all tags when empty).
- R4. Bulk edit enforces strict all-or-nothing kind eligibility: when any selected row has `kind === "transfer"`, **Edit** is disabled on the bulk bar with an explanatory hover/focus tooltip; when any selected row has `kind === "income"`, Category and Tags remain editable, `Unassigned` is hidden from Account, and Account only offers accounts matching the shared currency of all selected income rows (or disables Account with an inline reason if selected income rows have mixed currencies or zero matching accounts exist).
- R5. Account and Category initialize to a **"No change"** sentinel displaying either the shared current value or `"Mixed"`, dirty tracking ensures untouched fields are omitted from the mutation payload, **Apply** stays disabled until at least one field or review toggle is active (and while any inline tag creation is in flight), and a live pre-save summary above **Apply** lists the affected row count and exact changes.

**Cross-account Duplicate merge and Combine**
- R6. **Duplicate merge** and **Combine** allow same-currency expense transactions with differing `account_id` values while preserving existing expense-only, minimum-count, equal-currency, and (for Duplicate merge) exact-two-row and equal-amount rules.
- R7. Both Duplicate merge and Combine display a prominent account-mismatch banner whenever selected rows have more than one distinct `account_id` (counting `null` as distinct), and Duplicate merge radio cards display each row's account badge alongside a `Provisional` badge when applicable.
- R8. Duplicate merge renders a surviving **Account** selector synced to the chosen kept row's account whenever `keepId` changes and overridable to any account or `Unassigned`; Combine pre-fills a confirmed account over provisional or unassigned accounts whenever the selected rows contain exactly one distinct confirmed account, falling back to the primary transaction's account otherwise.

**Feedback, selection, and Provisional account cleanup**
- R9. On Bulk edit success, the dialog closes, row selection clears (restoring the filter toolbar), transaction-related queries invalidate, and a plain success toast confirms `"Updated N transaction(s)"` without undo.
- R10. `AccountOption` carries `status` (`"provisional" | "confirmed"`), and every transaction editing account picker (Transaction Inspector, Add Transaction, Combine, Duplicate merge, and Bulk edit) groups Confirmed accounts first and Provisional accounts below with a `Provisional` badge visible both in the dropdown list and when a provisional account is selected in the closed trigger.
- R11. Bulk edit, Duplicate merge, and Combine never auto-delete provisional accounts; instead they detect any provisional account previously referenced by participating rows that now has zero ledger rows (`transactions.account_id`, `transactions.destination_account_id`, or `account_reconciliations.account_id`) and return `emptiedProvisionalAccounts`.
- R12. Whenever Bulk edit, Duplicate merge, or Combine returns one or more `emptiedProvisionalAccounts`, the UI shows a non-blocking `info` toast naming the emptied provisional account(s) with a real navigation link to `/accounts`.

### Acceptance Examples

- AE1. Cross-account Duplicate merge emptying a Provisional account
  - **Covers:** R6, R7, R8, R11, R12
  - **Given:** Two same-currency, equal-amount Gmail expenses—Row A on Confirmed `BCA Visa` and Row B on Provisional `BCA 1234` (its only transaction).
  - **When:** The user selects both rows, opens Merge → Duplicate merge, picks Row A (Account auto-fills `BCA Visa`), and submits.
  - **Then:** Both rows merge into Row A on `BCA Visa` with `manual_override = 1`, Row B is deleted, `BCA 1234` remains in `accounts` (not deleted), and a non-blocking toast notifies that `BCA 1234` has no transactions with a link to `/accounts`.

- AE2. Bulk edit with untouched pre-filled Tags union
  - **Covers:** R2, R3, R5, R9
  - **Given:** Row 1 has `#tokyo` and Row 2 has `#work`, both on different accounts.
  - **When:** The user opens Bulk edit, sees `#tokyo` and `#work` pre-filled in Tags, changes only Category to `Transport` without touching Tags or the sync toggle, and clicks Apply.
  - **Then:** Both rows change to `Transport`, Row 1 keeps only `#tokyo`, Row 2 keeps only `#work`, selection clears, and a toast reads `"Updated 2 transactions"`.

- AE3. Bulk edit syncing differing Tags union without editing badges
  - **Covers:** R3, R5
  - **Given:** Row 1 has `#tokyo` and Row 2 has no tags.
  - **When:** The user opens Bulk edit, enables **"Apply these tags to all 2 transactions"**, sees `"Tags → replace across 2 transactions (1 tag)"` in the pre-save summary, and clicks Apply.
  - **Then:** Both rows end up with `#tokyo`.

- AE4. Mixed selection with transfer vs. mixed selection with income
  - **Covers:** R4
  - **Given:** A page selection containing 1 `transfer` and 3 `expense` rows.
  - **When:** The user looks at `TransactionListBulkBar` and hovers or focuses **Edit**.
  - **Then:** **Edit** is disabled and its tooltip explains that bulk edit is unavailable when transfers are selected. After unchecking the transfer and selecting an `IDR` `income` row alongside the expenses, **Edit** opens with `Unassigned` hidden from Account and only `IDR` accounts selectable.

### Success Criteria

- Fixing a mismatched-account duplicate takes one Merge dialog flow instead of opening the inspector drawer first.
- Applying Account, Category, and/or Tags across up to a full page (25 rows) completes in one atomic `POST /api/transactions/bulk` call with zero accidental overwrites of untouched fields.
- All automated Go domain tests, TypeScript unit tests, generated type checks, `bun run lint` (`eslint && bunx fallow audit`), and `bun run build` pass cleanly without complexity suppressions.

### Scope Boundaries

**Deferred to Follow-Up Work**
- **Grouping/badging Provisional accounts in `TransactionListFilters` Account dropdown:** Not required by the five editing pickers (R10); can later reuse the `lib/account-options.ts` helper while preserving `"All accounts"` and `"Unassigned"` sentinels.
- **Bulk editing Note and Remark:** Excluded from R2; revisit if reviewers need batch note append or remark normalization.
- **Cross-page selection ("Select all N matching filter"):** Selection remains scoped to the current page (25 rows).

**Non-goals (considered and not built)**
- **Timed Undo toast for Bulk edit:** Not built per user choice (R9); pre-save summary plus plain toast avoid multi-row snapshot/conflict restoration machinery. Revisit only if accidental multi-row tag overwrites prove common in practice.
- **Auto-deleting emptied Provisional accounts:** Not built (R11) because deleting without merging on `/accounts` drops `account_identifiers` and causes the LLM to recreate the provisional account on the next sync.
- **Unreview action (`reviewed: 1 → 0`):** Not built; review status stays one-way across the app, mitigated by defaulting the Bulk edit review checkbox to unchecked (R2).
- **Read-only Assistant write tools:** Out of scope; `PRODUCT.md` keeps `/assistant` strictly read-only.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Dedicated `POST /api/transactions/bulk` route running inside `db.RunImmediateTx`** — matches every sibling action route under `app/api/transactions/` (`delete`, `review`, `merge`) and acquires SQLite's write lock upfront on the single-connection `goRoutes` pool rather than GORM's deferred transaction (per `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md` and `sqlite-savepoint-release-and-cancellation-in-immediate-tx.md`). Uses `httpx.DecodeJSONWithKeys` for `HasAccountID`, `HasCategory`, and `HasTagIDs` so omitted JSON keys stay untouched while `"account_id": null` and `"tag_ids": []` explicitly clear values; also aligns `DuplicateMergeTransactions` and `CombineTransactions` onto `db.RunImmediateTx`. Supports R1, R2, R4, R5.
- KTD2. **Conditional `manual_override = 1` protection against Gmail re-extraction** — `recomputeTransactionFromSources` (`internal/domain/extraction.go`) only skips overwriting `gmail` rows when `manual_override == 1`, and prioritizes `card_charge` sources over `receipt` sources when recomputing accounts. Therefore `BulkUpdateTransactions` sets `manual_override = 1` on `source_type == "gmail"` rows if and only if at least one data field changed (`HasAccountID || HasCategory || HasTagIDs`, including clearing `account_id` to `null`), never for a mark-reviewed-only call; `DuplicateMergeTransactions` sets `manual_override = 1` on a `gmail` `keepTx` whenever `account_id` changed OR `!nullableStringEqual(keepTx.AccountID, dropTx.AccountID)`. Supports R2, R6, R8.
- KTD3. **Shared `findEmptiedProvisionalAccounts` inside the mutation transaction** — collects distinct non-nil prior `account_id`s from **all** participating rows before updates or deletes (`keepTx` + `dropTx` for Duplicate merge, all selected rows for Combine, and rows whose `account_id` changes for Bulk edit), then queries `accounts WHERE id IN ? AND status = 'provisional' ORDER BY name ASC` and filters with existing `hasAccountLedgerRows(tx, id)` (`internal/domain/accounts.go`). Embeds `TransactionListItem` inside `MergeTransactionResult` (with matching `typeSpecs` overrides in `cmd/gen-ts-types/main.go`) so top-level JSON and existing Go test field accesses stay backwards-compatible while returning `emptiedProvisionalAccounts`. Supports R11.
- KTD4. **Centered `Dialog` for `BulkEditTransactionsDialog` with open-time selection snapshotting** — matches `ManualMergeDialog` (`Dialog` shell, `next/dynamic` + `useHasOpened` lazy mount in `TransactionLedgerDialogs`) per user decision (session-settled: user-approved — chosen over `Drawer`, inline popovers, or hybrid: keeps multi-row bulk dialogs visually unified and toolbar compact). *Conflict note:* `docs/solutions/design-patterns/reuse-shadcn-controls-in-feature-forms.md` recommends `Drawer` for bulk tag forms; `Dialog` stays as explicitly settled by the user. To prevent focus/sync/midnight refetches from mutating `selectedTransactions` mid-edit (`hooks/use-ledger-freshness-polling.ts`), `TransactionsView` snapshots the selected rows and increments a `sessionKey` counter on dialog open for both Bulk Edit and Merge (matching `transferTargets`). Supports R1, R5, R9.
- KTD5. **Direct `TagMultiSelect` wiring without `draftTagNames` plus fallback tag seeding** — codebase inspection established that `TagMultiSelect` creates user-typed tags immediately via `POST /api/tags` (`createTagApi`) and uses `draftTagNames` only for Magic LLM enrichment (correcting the earlier assumption in `docs/bulk-action-edit-design.md`). Bulk edit omits `draftTagNames`, submits `tag_ids` only, wraps `TagMultiSelect`'s functional `onChange` updater to mark Tags dirty, resets popover state via `key={sessionKey}`, disables **Apply** while `tagCreatePending` is true (`docs/solutions/ui-bugs/magic-enrichment-drops-pending-tag-selection.md`), and merges fallback `{ id, name }` entries from `selectedTransactions[].tags` into `tags` so pre-filled badges never vanish while `tagsQuery` resolves. Supports R3, R5.
- KTD6. **Single shared `TransactionAccountSelect` enforcing Base UI `items` and Provisional indicators** — centralizes Confirmed/Provisional grouping (`lib/account-options.ts`), `<SelectGroup>`/`<SelectLabel>`/`<SelectSeparator>`, `Provisional` `<Badge variant="outline">` in both the popup and closed trigger, optional `"No change"` / `"Unassigned"` sentinels, currency filtering for income, and fallback labels for async/missing account IDs. Always passes a flat `items` array to `<Select>` to satisfy `@base-ui/react/select` closed-trigger resolution (`docs/solutions/ui-bugs/base-ui-select-items-label-resolution.md`). Reused by `TransactionAccountField` (covering Inspector, Add Transaction, Combine), Duplicate merge, and Bulk edit. Supports R4, R5, R8, R10.
- KTD7. **Accessible disabled tooltip and stacked link-safe toasts** — passes `focusableWhenDisabled` with `aria-disabled:opacity-50 aria-disabled:hover:bg-transparent` directly on the disabled Bulk edit `<Button>` inside `IconTooltip` (matching `TransactionInspectorDrawer`) so keyboard focus, button role, and pointer hover remain intact without a roleless wrapper span. Emits Bulk edit's plain `success` toast and (when `emptiedProvisionalAccounts.length > 0` on Bulk edit, Duplicate merge, or Combine) a separate `info` toast (`timeout: 10000`) whose `data.details` renders `<Link href="/accounts" className="underline">Review on Accounts</Link>` directly rather than `<Button render={<Link />}>` (`docs/solutions/ui-bugs/base-ui-button-render-link-semantics.md`). Supports R4, R9, R12.
- KTD8. **Server-driven pagination clamping after Bulk edit** — unlike `deleteTransactionsMutation`, Bulk edit must NOT eagerly subtract `selectedIds.length` from `totalCount` (edited rows often stay in view on page 2); rely on `invalidateTransactionRelatedQueries(queryClient)` and `useLedgerQueryState`'s existing `deriveEffectivePage` effect to clamp only if rows actually leave the active filter. Supports R9.
- KTD9. **Fallow `CC <= 4` decomposition and `transactions-view.tsx` line-budget extraction** — `.fallowrc.json` enforces `maxFileLines: 500` (`transactions-view.tsx` is currently 497 lines, and `transactions-view-hooks.ts` is 389 lines) and `bunx fallow audit` flags any new or modified TS/TSX function with `CC >= 5` via estimated CRAP (`docs/solutions/workflow-issues/fallow-estimated-crap-flags-cc5-without-coverage.md`). Extract `TransactionsLedgerTabPanel` out of `transactions-view.tsx` into `transactions-view-sections.tsx` with explicit props (matching `SkippedTabPanel`, avoiding any circular import back to `transactions-view.tsx`), place all Bulk edit, account-grouping, and merge-eligibility logic into small (`CC <= 4`) pure `lib/` helpers without suppression comments, and co-locate new UI components with the unit that first imports them so every atomic unit commit passes `bunx fallow audit` with zero unreferenced files.

### High-Level Technical Design

#### Component & Data Flow Topology

```mermaid
flowchart TB
  View["TransactionsView (snapshots selected rows + sessionKey)"]
  Bar["TransactionListBulkBar (Edit, Merge, Mark reviewed, Delete)"]
  Dialogs["TransactionLedgerDialogs (dynamic + useHasOpened)"]
  BulkDlg["BulkEditTransactionsDialog"]
  MergeDlg["ManualMergeDialog (Duplicate & Combine)"]
  AccSel["TransactionAccountSelect (Confirmed/Provisional groups + flat items)"]
  Toast["provisional-account-toast (useToastManager + Link /accounts)"]
  BulkAPI["POST /api/transactions/bulk"]
  MergeAPI["POST /api/transactions/merge"]
  Domain["Go Domain (db.RunImmediateTx + findEmptiedProvisionalAccounts)"]
  DB[("SQLite (transactions, transaction_tags, accounts)")]

  View --> Bar
  View --> Dialogs
  Dialogs --> BulkDlg
  Dialogs --> MergeDlg
  BulkDlg --> AccSel
  MergeDlg --> AccSel
  BulkDlg --> Toast
  MergeDlg --> Toast
  BulkDlg --> BulkAPI
  MergeDlg --> MergeAPI
  BulkAPI --> Domain
  MergeAPI --> Domain
  Domain --> DB
```

#### Bulk Edit Dirty-State & Submit Gate

```mermaid
flowchart TB
  Open["Dialog opens (snapshot rows, reset sessionKey)"]
  Init["Account: No change | Category: No change | Tags: pre-filled union (untouched) | Reviewed: unchecked"]
  Act{"User action"}
  EditAcc["Pick Account or Unassigned -> accountDirty = true (re-pick No change -> false)"]
  EditCat["Pick Category -> categoryDirty = true (re-pick No change -> false)"]
  EditTags["Add/remove badge via TagMultiSelect -> tagsEdited = true (hides sync toggle)"]
  SyncTags["Toggle 'Apply these tags to all N' (when hasDifferingTags && !tagsEdited) -> syncTags = true/false"]
  ResetTags["Click 'Reset to no change' (when tagsEdited || syncTags) -> restore initialTagIds, clear tagsEdited & syncTags"]
  ToggleRev["Toggle 'Mark selected as reviewed' -> markReviewed = true/false"]
  Gate{"Any active change (accountDirty || categoryDirty || tagsEdited || syncTags || markReviewed) AND !tagCreatePending AND !isPending?"}
  Disabled["Apply disabled"]
  Ready["Render live pre-save summary; Apply enabled"]

  Open --> Init --> Act
  Act --> EditAcc --> Gate
  Act --> EditCat --> Gate
  Act --> EditTags --> Gate
  Act --> SyncTags --> Gate
  Act --> ResetTags --> Gate
  Act --> ToggleRev --> Gate
  Gate -->|no| Disabled
  Gate -->|yes| Ready
```

#### Directional API Contracts

Directional shapes (not copy-paste signatures); exact Go/TS types are generated through `cmd/gen-ts-types`.

- **`POST /api/transactions/bulk`**
  - Request JSON: `{ transactionIds: string[], account_id?: string | null, category?: string, tag_ids?: string[], markReviewed?: boolean }` (presence of `account_id`, `category`, `tag_ids` keys drives `HasAccountID`, `HasCategory`, `HasTagIDs`).
  - Response JSON (`BulkUpdateTransactionsResult`): `{ updatedCount: number, emptiedProvisionalAccounts: EmptiedProvisionalAccount[] }`.
  - Status codes: `400` (empty IDs, no active changes, blank/null `category` when present, null/empty `account_id` or currency mismatch when `account_id` is present for income, unknown category/tag/account), `404` (any ID missing), `409` (any selected row is `transfer`).
- **`POST /api/transactions/merge` (`mode: "duplicate"` and `mode: "combine"`)**
  - Duplicate request adds optional `account_id?: string | null` (`HasAccountID` via `rawMap`).
  - Both modes return `MergeTransactionResult`: embedded `TransactionListItem` fields + `emptiedProvisionalAccounts: EmptiedProvisionalAccount[]`.
- **`GET /api/accounts?view=options`**
  - `AccountOption`: `{ id, name, type, currency, status: AccountStatus }`.

### System-Wide Impact

- **Balances & spending summaries:** Bulk account reassignment and cross-account merges shift account balances (`computed_balance_minor`, `uncounted_foreign_count`) and category/tag breakdowns; calling existing `invalidateTransactionRelatedQueries(queryClient)` keeps `/`, `/transactions`, `/accounts`, and `/categories` caches coherent.
- **Email extraction & sync:** Setting `manual_override = 1` on Gmail rows (KTD2) prevents future Gmail syncs or `split` recomputations from reverting user-chosen accounts, categories, or tags.
- **Domain glossary:** `CONCEPTS.md` currently defines **Combine** as requiring matching accounts and must be updated in U2 alongside relaxing `CombineTransactions`.
- **Type generation invariant:** `cmd/gen-ts-types/main_test.go` fails `go test` if `lib/api/types.generated.ts` drifts from Go structs, so U1 and U2 must regenerate types in the same unit as Go struct changes.

### Risks & Dependencies

- **Risk — Fallow `CC >= 5` or `maxFileLines: 500` rejections:** Mitigated by keeping all branching in small `lib/` helpers (`CC <= 4`) and refactoring `transactions-view.tsx` (497 lines) in U6 before wiring bulk edit state (KTD9).
- **Risk — Base UI `<Select>` showing raw IDs when closed:** Mitigated by routing all five editing pickers through `TransactionAccountSelect` with a required flat `items` builder and unit-tested fallback entries (KTD6).
- **Risk — Accidental tag homogenization without undo:** Mitigated by keeping Tags untouched until edited or explicitly synced via the differing-tags toggle, and spelling out `"Tags → replace across N transactions (K tags)"` or `"Tags → clear all tags"` in the pre-save summary (R3, R5).
- **Risk — Inline tag creation racing Apply:** Mitigated by disabling Apply while `tagCreatePending` is true (KTD5).

### Sources / Research

- Origin design record: `docs/bulk-action-edit-design.md`
- Domain vocabulary and product positioning: `CONCEPTS.md`, `PRODUCT.md`
- Codebase anchors: `internal/domain/transactions_mutations.go`, `internal/domain/accounts.go` (`hasAccountLedgerRows`, `ListAccountOptions`), `internal/domain/extraction.go` (`recomputeTransactionFromSources`), `app/api/transactions/merge/route.go`, `cmd/gen-ts-types/main.go`, `components/transactions/transaction-list-bulk-bar.tsx`, `components/transactions/manual-merge-dialog.tsx`, `components/transactions/transaction-form.tsx`, `components/tags/tag-multi-select.tsx`, `components/sync/sync-toast.tsx`, `hooks/use-ledger-freshness-polling.ts`
- Institutional learnings applied:
  - `docs/solutions/ui-bugs/base-ui-select-items-label-resolution.md`
  - `docs/solutions/ui-bugs/base-ui-button-render-link-semantics.md`
  - `docs/solutions/ui-bugs/magic-enrichment-drops-pending-tag-selection.md`
  - `docs/solutions/design-patterns/reuse-shadcn-controls-in-feature-forms.md`
  - `docs/solutions/workflow-issues/fallow-estimated-crap-flags-cc5-without-coverage.md`
  - `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md`
  - `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md`
  - `docs/solutions/database-issues/sqlite-savepoint-release-and-cancellation-in-immediate-tx.md`

---

## Implementation Units

### U1. Backend AccountOption status, emptied-provisional helper, and Bulk Update API

- **Goal:** Expose `AccountOption.Status`, add reusable emptied-provisional detection, implement atomic `BulkUpdateTransactions` + `POST /api/transactions/bulk`, and regenerate TypeScript API types.
- **Requirements:** R1, R2, R3, R4, R5, R10, R11 (and KTD1, KTD2, KTD3)
- **Dependencies:** None
- **Files:**
  - `internal/domain/accounts.go` (modify)
  - `internal/domain/transactions_mutations.go` (modify)
  - `app/api/transactions/bulk/route.go` (create)
  - `cmd/gen-ts-types/main.go` (modify)
  - `lib/api/types.generated.ts` (modify via `bun run generate:types`)
  - `internal/domain/accounts_test.go` (modify — tests Go domain account option queries; misses HTTP route JSON decoding, covered by route vet and build)
  - `internal/domain/transactions_test.go` (modify — tests Go domain bulk update invariants against SQLite; misses HTTP route JSON key parsing, covered by route review/vet)
- **Approach:**
  1. Add `Status string` (`json:"status"`) to `AccountOption` and select `"status"` in `ListAccountOptions` (`internal/domain/accounts.go`).
  2. Add `EmptiedProvisionalAccount` (`id`, `name`) and a shared helper `findEmptiedProvisionalAccounts(tx, candidateIDs)` reusing `hasAccountLedgerRows(tx, id)` per KTD3.
  3. Implement `BulkUpdateTransactionsInput`, `BulkUpdateTransactionsResult`, and `BulkUpdateTransactions` inside `db.RunImmediateTx` per KTD1 and KTD2: deduplicate IDs (`normalizeTransactionIDs`), reject empty IDs or no-op payloads (`400`), load all rows and reject missing IDs (`404`) or any `transfer` (`409`), validate `category` (non-empty when `HasCategory`), validate `account_id` per row (enforcing non-null and matching currency for `income` rows while permitting `null` and foreign currency for `expense` rows), validate `tag_ids` once (`validateSelectedTagIDs`) and replace `transaction_tags` for every selected row when `HasTagIDs`, set `manual_override = 1` on `gmail` rows only when `HasAccountID || HasCategory || HasTagIDs`, update `reviewed = 1` only when `MarkReviewed` is true, and return `updatedCount` plus `emptiedProvisionalAccounts`.
  4. Create `app/api/transactions/bulk/route.go` exporting `POST` using `httpx.DecodeJSONWithKeys` to populate `HasAccountID`, `HasCategory`, `HasTagIDs` (rejecting `"tag_ids": null` with `400` when the key is present) and `httpx.WriteDomainErrorWithFallback`.
  5. Register `AccountOption` `status: "AccountStatus"` override plus `EmptiedProvisionalAccount` and `BulkUpdateTransactionsResult` in `cmd/gen-ts-types/main.go` and regenerate `lib/api/types.generated.ts`.
- **Execution note:** Implement `BulkUpdateTransactions` and `findEmptiedProvisionalAccounts` test-first in `internal/domain/transactions_test.go` so all-or-nothing rollback and `manual_override` invariants are locked before wiring the UI.
- **Patterns to follow:** `app/api/transactions/[id]/route.go` (`httpx.DecodeJSONWithKeys`), `app/api/transactions/review/route.go` (bulk `POST` envelope), `internal/domain/transfers.go` (`db.RunImmediateTx`), `internal/domain/accounts.go` (`hasAccountLedgerRows`).
- **Test scenarios:**
  - `ListAccountOptions` returns `Status: "confirmed"` for confirmed accounts and `Status: "provisional"` for provisional accounts in existing deterministic order (`accounts_test.go`).
  - Bulk updating Account, Category, and Tags on multiple expenses updates all rows in one transaction, sets `manual_override = 1` on Gmail rows, leaves `reviewed` unchanged when `MarkReviewed` is false, and sets `reviewed = 1` when `MarkReviewed` is true.
  - Bulk edit with only `MarkReviewed: true` sets `reviewed = 1` on unreviewed rows without setting `manual_override = 1` on Gmail rows.
  - Bulk edit with `HasTagIDs: true` and `TagIDs: []` clears all tags across all selected rows; omitting `HasTagIDs` leaves each row's distinct existing tags intact.
  - Bulk edit clearing Account to `null` (`HasAccountID: true, AccountID: nil`) on Gmail expenses sets `account_id = NULL` and `manual_override = 1`.
  - Mixed selection containing one `transfer` fails atomically with `ConflictError` and rolls back all changes to the other selected rows.
  - Mixed selection containing an `income` row succeeds for Category/Tags and for a same-currency Account, and fails atomically with `ValidationError` when setting Account to `nil` or to a different-currency Account (leaving expenses untouched).
  - Error paths: empty `transactionIds` (`ValidationError`), no active fields and `MarkReviewed: false` (`ValidationError`), `HasCategory: true` with empty/nil category (`ValidationError`), unknown category/account/tag (`ValidationError`), and missing transaction ID (`NotFoundError`).
  - Moving the last transaction(s) off one or two provisional accounts returns them sorted in `emptiedProvisionalAccounts` without deleting them; moving off a provisional account that still has a reconciliation or another transaction omits it; moving off a confirmed account omits it.
- **Verification:** `go test -count=1 ./internal/... ./cmd/...` passes (including `TestGenerateTypeScript_MatchesCommittedFile`), per-file `go vet` on `app/api/transactions/bulk/route.go` passes, and `bun run check:types` passes.

---

### U2. Backend cross-account Duplicate Merge and Combine + glossary update

- **Goal:** Relax `DuplicateMergeTransactions` and `CombineTransactions` to allow differing accounts on same-currency expenses, accept optional `account_id` on Duplicate merge, return `emptiedProvisionalAccounts` from both, regenerate types, and update `CONCEPTS.md`.
- **Requirements:** R6, R8, R11 (and KTD2, KTD3)
- **Dependencies:** U1
- **Files:**
  - `internal/domain/transactions_mutations.go` (modify)
  - `app/api/transactions/merge/route.go` (modify)
  - `cmd/gen-ts-types/main.go` (modify)
  - `lib/api/types.generated.ts` (modify via `bun run generate:types`)
  - `CONCEPTS.md` (modify)
  - `internal/domain/transactions_test.go` (modify — tests Go domain merge/combine invariants against SQLite; misses HTTP route JSON decoding, covered by route vet and build)
- **Approach:**
  1. Introduce `DuplicateMergeInput` (adding `HasAccountID` and `AccountID *string`) and `MergeTransactionResult` embedding `TransactionListItem` plus `EmptiedProvisionalAccounts []EmptiedProvisionalAccount`.
  2. Update `DuplicateMergeTransactions` to run inside `db.RunImmediateTx`, drop the same-account conflict check while keeping expense-only, same-currency, and equal-amount checks, collect prior `account_id`s from both `keepTx` and `dropTx` before deletion, resolve/apply optional `AccountID` when `HasAccountID` is true, set `manual_override = 1` on Gmail `keepTx` per KTD2, and compute `EmptiedProvisionalAccounts` via `findEmptiedProvisionalAccounts`.
  3. Update `CombineTransactions` and `loadValidatedCombineSources` to run inside `db.RunImmediateTx`, drop the same-account conflict check while keeping expense-only and same-currency checks, collect prior `account_id`s from all participating rows before deletion, and return `MergeTransactionResult` with `EmptiedProvisionalAccounts`.
  4. Update `app/api/transactions/merge/route.go` so `mode: "duplicate"` reads optional `account_id` + `HasAccountID` from `rawMap` and returns `MergeTransactionResult`.
  5. Register `MergeTransactionResult` in `cmd/gen-ts-types/main.go` (carrying `TransactionListItem`'s field overrides for `source_type`, `manual_override`, `reviewed`, and `sourceRoles`), regenerate `lib/api/types.generated.ts`, and update the `Combine` entry in `CONCEPTS.md` to reflect same-currency consolidation across accounts.
- **Patterns to follow:** `app/api/transactions/merge/route.go` (`combine` `rawMap` presence checks), `internal/domain/transactions_mutations.go` (`resolveOptionalAccountID`).
- **Test scenarios:**
  - Covers AE1. Duplicate merge of two equal-amount, same-currency expenses on different accounts (one confirmed, one provisional) succeeds, defaults to `keepTx`'s account when `HasAccountID` is false, sets `manual_override = 1` on a Gmail `keepTx`, and reports the emptied provisional account without deleting it.
  - Duplicate merge with `HasAccountID: true` overrides the surviving account to a third account or `nil` (`Unassigned`) and reports any emptied provisional account(s) from both `keepTx` and `dropTx`.
  - Duplicate merge of two same-account Gmail expenses without `HasAccountID` preserves existing `manual_override` behavior and returns empty `emptiedProvisionalAccounts`.
  - Duplicate merge still rejects mismatched currency, mismatched amount, non-expense (`income` or `transfer`), or unknown override `account_id`.
  - Combine of two or more same-currency expenses across different accounts (including `null` + provisional + confirmed) succeeds, sums amounts, applies the requested `account_id`, and returns all provisional accounts emptied by absorbed rows.
  - Combine still rejects mismatched currency, non-expense rows, or fewer than two distinct transactions.
- **Verification:** `go test -count=1 ./internal/... ./cmd/...` passes with updated existing merge tests, per-file `go vet` on `app/api/transactions/merge/route.go` passes, `bun run check:types` passes, and `CONCEPTS.md`'s `Combine` definition no longer requires matching accounts.

---

### U3. Shared TransactionAccountSelect and API client bindings

- **Goal:** Build the reusable Confirmed/Provisional account grouping helper and `TransactionAccountSelect` component (wiring `TransactionAccountField` so Inspector, Add Transaction, and Combine inherit it automatically), and add typed Bulk edit and Merge API client functions.
- **Requirements:** R9, R10 (and KTD6, KTD9)
- **Dependencies:** U1, U2
- **Files:**
  - `lib/account-options.ts` (create)
  - `lib/account-options.test.ts` (create — tests pure grouping, income currency filtering, sentinel, and flat `items` builder; misses DOM rendering of Base UI `Select`, verified via typecheck/lint/manual UI check)
  - `components/transactions/transaction-account-select.tsx` (create)
  - `components/transactions/transaction-form.tsx` (modify)
  - `lib/api/transactions.ts` (modify)
  - `lib/api/transactions.test.ts` (modify — tests request body and URL construction for `bulkUpdateTransactionsApi` and duplicate merge `account_id`; misses real server round-trip, covered by U1/U2 Go tests)
- **Approach:**
  1. Create `lib/account-options.ts` with small (`CC <= 4`) pure helpers that split `AccountOption[]` into `confirmed` and `provisional` arrays, filter by optional required currency, and build the flat Base UI `items` array including optional `"No change"` sentinel, optional `"Unassigned"` / `"Choose an account"` sentinel, and missing-ID fallback entry.
  2. Create `components/transactions/transaction-account-select.tsx` rendering `@/components/ui/select` with the flat `items` prop, `<SelectGroup>` + `<SelectLabel>Provisional</SelectLabel>` + `<SelectSeparator />` when provisional accounts exist, `<Badge variant="outline">Provisional</Badge>` inside provisional `SelectItem` rows, and an inline `Provisional` indicator inside the closed `<SelectTrigger>` whenever the selected value resolves to a provisional account.
  3. Refactor `TransactionAccountField` in `components/transactions/transaction-form.tsx` to delegate to `TransactionAccountSelect`, keeping `transaction-form.tsx` well below 500 lines and upgrading Inspector, Add Transaction, and Combine together.
  4. Update `lib/api/transactions.ts` to add `bulkUpdateTransactionsApi` (`POST /api/transactions/bulk` returning `BulkUpdateTransactionsResult`) and update `duplicateMergeTransactionsApi` (accepting optional `account_id?: string | null`) and `combineTransactionsApi` to return `MergeTransactionResult`.
- **Patterns to follow:** `components/accounts/account-card.tsx` (`<Badge variant="outline">Provisional</Badge>`), `lib/transaction-list.ts` (pure filter option builders).
- **Test scenarios:**
  - `lib/account-options.test.ts`: groups confirmed accounts before provisional accounts preserving order within each group.
  - `lib/account-options.test.ts`: includes `"No change"` and `"Unassigned"` sentinels only when requested, and filters accounts to a required currency when provided (returning empty selectable list when zero accounts match).
  - `lib/account-options.test.ts`: appends a fallback item in flat `items` when controlled `value` is absent from `accounts` (stale/loading ID) so Base UI never displays a raw UUID.
  - `lib/account-options.test.ts`: identifies whether a selected value belongs to a provisional account for closed-trigger badging.
  - `lib/api/transactions.test.ts`: `bulkUpdateTransactionsApi` sends only supplied keys to `POST /api/transactions/bulk` (preserving explicit `account_id: null` and `tag_ids: []` while omitting untouched keys).
  - `lib/api/transactions.test.ts`: `duplicateMergeTransactionsApi` sends `account_id` only when supplied (including `null` for Unassigned) and omits it when untouched.
- **Verification:** `bun test`, `bun run typecheck`, and `bun run lint` (`eslint && bunx fallow audit`) pass with zero complexity warnings and zero unreferenced files or exports.

---

### U4. Cross-account Duplicate Merge and Combine UI + emptied-provisional toast

- **Goal:** Relax client merge eligibility for differing accounts, add mismatch banners and surviving-account selection to Duplicate merge and Combine, pre-fill Combine with unambiguous confirmed accounts through the draft reducer, and create and wire the shared emptied-provisional toast helper.
- **Requirements:** R6, R7, R8, R10, R12 (and KTD6, KTD7, KTD9)
- **Dependencies:** U2, U3
- **Files:**
  - `lib/transaction-merge.ts` (modify)
  - `lib/transaction-merge.test.ts` (modify — tests pure eligibility and `accountsDiffer` derivation; misses dialog interaction, verified in typecheck/build/manual smoke)
  - `lib/transaction-draft-combine.ts` (modify)
  - `lib/transaction-draft.ts` (modify — forward `action.accounts` from `DRAFT_ACTION_HANDLERS.reset_combine` to `createCombineDraft`)
  - `lib/transaction-draft-types.ts` (modify)
  - `hooks/use-transaction-draft.ts` (modify)
  - `lib/transaction-draft.test.ts` (modify — tests deduplicated confirmed-account default selection in `createCombineDraft` and reducer propagation via `transactionDraftReducer`)
  - `components/transactions/provisional-account-toast.tsx` (create — immediately imported by `ManualMergeDialog` and reused in U6)
  - `components/transactions/manual-merge-helpers.ts` (modify)
  - `components/transactions/duplicate-transaction-picker.tsx` (modify)
  - `components/transactions/manual-merge-combine-body.tsx` (modify)
  - `components/transactions/manual-merge-dialog.tsx` (modify)
- **Approach:**
  1. Update `getMergeEligibility` (`lib/transaction-merge.ts`) to require matching `currency` only (not `account_id`), return `accountsDiffer: boolean`, and update helper copy (`"Currencies must match to merge."` / `"Currencies must match to combine."`).
  2. Update `createCombineDraft` (`lib/transaction-draft-combine.ts`), `DRAFT_ACTION_HANDLERS.reset_combine` (`lib/transaction-draft.ts`), `TransactionDraftAction` (`lib/transaction-draft-types.ts`), and `useTransactionDraft.resetCombine` (`hooks/use-transaction-draft.ts`) to accept and forward `accounts?: readonly AccountOption[]`, deduplicating distinct confirmed `account_id`s across selected rows and pre-filling that confirmed account when exactly one distinct confirmed account exists (otherwise keeping `primary.account_id ?? null`).
  3. Create `components/transactions/provisional-account-toast.tsx` exporting a small hook/helper (`notifyEmptiedProvisionalAccounts`) built on `useToastManager()` that formats singular and multi-account copy (listing up to 2 names + `"and K more"` for 3+) and renders `<Link href="/accounts" className="underline">Review on Accounts</Link>` inside `toast.data.details` with `timeout: 10000` (per KTD7, never `<Button render={<Link />}>`).
  4. Update `ManualMergeCombineBody` to render a prominent account-mismatch notice when `accountsDiffer` is true and resolve `missingAccountLabel` across all `transactions` (not only `primaryTransaction`).
  5. Update `DuplicateTransactionPicker` to accept `accounts` and render each row's account badge plus `<Badge variant="outline">Provisional</Badge>` when that row's account is provisional.
  6. Update `ManualMergeDialog` (accepting `sessionKey` from U6's snapshot or selection key) to show the mismatch banner in duplicate mode when `accountsDiffer` is true, render `TransactionAccountSelect` below `DuplicateTransactionPicker` (disabled with `"Select a transaction to keep first"` until `keepId` is chosen, synced to the newly picked row's account whenever `keepId` changes, and overridable to any account or `Unassigned`), pass `account_id` to `duplicateMergeTransactionsApi` when changed or cross-account, and call `notifyEmptiedProvisionalAccounts(result.emptiedProvisionalAccounts)` in both mutations' `onSuccess` (staying silent when empty).
- **Patterns to follow:** `components/transactions/manual-merge-dialog.tsx` (modal layout and `SubmitEvent`), `components/transactions/transaction-row.tsx` (account badge styling by `accountType`), `components/sync/sync-toast.tsx` (`useToastManager` + `<Link href="/accounts">` in `data.details`), `components/ui/alert.tsx` (mismatch callout banner).
- **Test scenarios:**
  - `lib/transaction-merge.test.ts`: two equal-amount, same-currency expenses on different accounts (including `null` vs concrete account) return `canDuplicate: true`, `canCombine: true`, and `accountsDiffer: true`.
  - `lib/transaction-merge.test.ts`: mismatched currencies return `canDuplicate: false` and `canCombine: false`; mismatched amounts with different accounts return `canDuplicate: false` and `canCombine: true`.
  - `lib/transaction-draft.test.ts`: `createCombineDraft` and `transactionDraftReducer` (`reset_combine` action) pre-fill `Confirmed A` when rows are `[Provisional B, Confirmed A]` or `[Confirmed A, Confirmed A, Provisional B]` (deduplicated single confirmed account), and fall back to the primary (latest) row's account when two distinct confirmed accounts `[Confirmed A, Confirmed C]` or zero confirmed accounts are present.
  - `lib/transaction-merge.test.ts` / helper tests: duplicate merge payload builder includes `account_id` when overridden (including `null` for Unassigned) and tracks `keepId` → default account sync cleanly.
- **Verification:** `bun test`, `bun run typecheck`, and `bun run lint` pass with all modified helpers at `CC <= 4` and zero unused files.

---

### U5. Pure bulk-edit state, eligibility, summary, and payload logic

- **Goal:** Build and thoroughly test the pure bulk-edit domain module (`lib/transaction-bulk-edit.ts`) governing kind eligibility, initial field labels, union tags, dirty/reset state transitions, pre-save summary strings, and request payload construction.
- **Requirements:** R2, R3, R4, R5, R9 (and KTD5, KTD9)
- **Dependencies:** U1, U3
- **Files:**
  - `lib/transaction-bulk-edit.ts` (create)
  - `lib/transaction-bulk-edit.test.ts` (create — tests every bulk-edit state transition, eligibility guard, tag union/differing check, reset behavior, summary string, and payload builder; misses React dialog event wiring, covered by U6 typecheck/lint/manual UI check)
- **Approach:**
  1. Create `lib/transaction-bulk-edit.ts` with small (`CC <= 4`) pure functions:
     - `getBulkEditEligibility(selected, accounts)`: blocks when `selected.length === 0` or any `kind === "transfer"`; for selections containing `income`, detects shared income currency (disabling Account if mixed currencies or zero matching accounts exist) and hides `Unassigned`.
     - `deriveBulkEditInitialState(selected)`: computes Account/Category `"No change"` sentinel display labels matching R5 (`"No change (Food)"` when shared vs `"No change (Mixed)"` when differing), deduplicated tag union (`initialTagIds`), fallback tag options (`selected[].tags`), `hasDifferingTags` (false for `N === 1` or identical sorted tag sets), and `hasUnreviewed`.
     - State transition helpers tracking `tagsEdited` separately from `syncTags` (`tagsDirty = tagsEdited || syncTags`) so manual badge edits hide the `"Apply these tags to all N transactions"` toggle (`hasDifferingTags && !tagsEdited`), and `"Reset to no change"` restores `selectedTagIds` to `initialTagIds` while clearing both `tagsEdited` and `syncTags`.
     - `buildBulkEditPayload(state, selectedIds)`: emits only dirty keys (`account_id`, `category`, `tag_ids`) plus `markReviewed` when checked; returns `null` when no change is active.
     - `buildBulkEditSummary(state, selectedCount, lookups)`: formats singular/plural pre-save summary lines (including `"Tags → clear all tags"` when `tagsDirty && selectedTagIds.length === 0` and `"Tags → replace across N transactions (K tags)"` otherwise).
- **Patterns to follow:** `lib/transaction-merge.ts`, `lib/transaction-list.ts` (small pure functions at `CC <= 4` paired with `node:test` + `node:assert/strict` unit tests).
- **Test scenarios:**
  - Covers AE2. `buildBulkEditPayload` omits `tag_ids` and `account_id` when only Category is dirty, even when `initialTagIds` is non-empty.
  - Covers AE3. Enabling `syncTags` on differing rows (`Row 1 [A]`, `Row 2 []`) makes payload active and emits `tag_ids: [A]` without editing badges; `hasDifferingTags` is `false` when `N === 1` or all rows share `[A]` or all rows have `[]`.
  - Covers AE4. `getBulkEditEligibility` disables bulk edit when any `transfer` is selected; allows `income` + `expense` with single income currency (hiding `Unassigned` and filtering Account to that currency); disables Account with explicit reason when income rows have mixed currencies or zero accounts match the income currency.
  - Editing badges sets `tagsEdited: true` (hiding the sync toggle); triggering `"Reset to no change"` restores `selectedTagIds` to `initialTagIds` and resets both `tagsEdited` and `syncTags` to `false`.
  - Removing all tags sets `tagsEdited: true`, emits `tag_ids: []`, and summarizes `"Tags → clear all tags"`.
  - Selecting `Unassigned` for expenses sets `accountDirty: true` and emits `account_id: null`; re-selecting `"No change"` resets `accountDirty: false`.
  - Checking only `"Mark selected as reviewed"` enables Apply and emits `{ transactionIds, markReviewed: true }` with no field keys.
  - Singular/plural formatting produces `"Will update 1 transaction"` / `"Updated 1 transaction"` for `N === 1` and plural forms for `N > 1`.
- **Verification:** `bun test`, `bun run typecheck`, and `bun run lint` pass with all new helpers at `CC <= 4` and zero unused exports.

---

### U6. BulkEditTransactionsDialog, TransactionsView refactor, Bulk bar Edit button, and dialog snapshotting

- **Goal:** Build `BulkEditTransactionsDialog`, extract `TransactionsLedgerTabPanel` out of `transactions-view.tsx` to stay under Fallow's 500-line limit, snapshot open-dialog selections with a `sessionKey` for both Bulk edit and Merge dialogs, wire the **Edit** button (with accessible `focusableWhenDisabled` tooltip) into `TransactionListBulkBar`, and lazy-mount `BulkEditTransactionsDialog` in `TransactionLedgerDialogs`.
- **Requirements:** R1, R2, R3, R4, R5, R9, R10, R12 (and KTD4, KTD5, KTD6, KTD7, KTD8, KTD9)
- **Dependencies:** U4, U5
- **Files:**
  - `components/transactions/bulk-edit-transactions-dialog.tsx` (create — immediately lazy-mounted by `TransactionLedgerDialogs`)
  - `components/transactions/transactions-view.tsx` (modify — stays well below 500 lines after extracting `TransactionsLedgerTabPanel`)
  - `components/transactions/transactions-view-sections.tsx` (modify — receives `TransactionsLedgerTabPanel` with explicit props, matching `SkippedTabPanel`)
  - `components/transactions/transaction-list.tsx` (modify)
  - `components/transactions/transaction-list-bulk-bar.tsx` (modify)
  - `components/transactions/transaction-ledger-dialogs.tsx` (modify)
  - `components/transactions/transactions-view-hooks.test.ts` (modify — tests extracted selection/snapshot helper; misses full page React mount, verified via build and manual UI walkthrough)
- **Approach:**
  1. Create `components/transactions/bulk-edit-transactions-dialog.tsx` matching `ManualMergeDialog`'s centered `Dialog` shell (`SubmitEvent<HTMLFormElement>`):
     - Resets local draft state on each `sessionKey` change (never retaining stale edits across Cancel → Reopen).
     - Renders `TransactionAccountSelect` (with `"No change"` sentinel + income currency guards/inline reason), a `<Select>` for Category with `"No change"` sentinel (passing flat `items` and reusing `buildCategoryIconMap` / `buildCategorySelectOptions` from `lib/categories.ts`), `TagMultiSelect` (`key={sessionKey}`, omitting `draftTagNames`, seeded with `tagsQuery` merged with fallback `selected[].tags`, functional `onChange` setting `tagsEdited = true`, `"Apply these tags to all N transactions"` checkbox shown when `hasDifferingTags && !tagsEdited`, and `"Reset to no change"` restoring `initialTagIds` when `tagsEdited || syncTags`), and optional `"Mark selected as reviewed"` checkbox when `hasUnreviewed`.
     - Displays the live pre-save summary banner when changes are active, disables **Apply** when no changes are active or `tagCreatePending || isPending`, and shows an inline destructive `Alert` on API errors while keeping selection and edits intact.
     - On `bulkUpdateTransactionsApi` success: calls `invalidateTransactionRelatedQueries(queryClient)` (no client-side `totalCount` subtraction per KTD8), calls `onSuccess()` and `onClose()`, shows plain `success` toast (`"Updated N transaction(s)"`), and calls `notifyEmptiedProvisionalAccounts(res.emptiedProvisionalAccounts)`.
  2. Extract `TransactionsLedgerTabPanel` from `components/transactions/transactions-view.tsx` (currently 497/500 lines) into `components/transactions/transactions-view-sections.tsx` with explicit props (matching `SkippedTabPanel`, without importing `ConfiguredTransactionsController` back from `transactions-view.tsx` so no circular dependency is introduced).
  3. Add snapshotted dialog state in `useConfiguredTransactionsController`: `bulkEditSession: { key: number; transactions: TransactionListItem[] } | null` and `mergeSession: { key: number; mode: ManualMergeMode; transactions: TransactionListItem[] } | null` so opening Bulk Edit or Merge snapshots `selectedTransactions` and bumps a monotonic `sessionKey` (preventing background refetches from mutating open dialogs per KTD4).
  4. Add the **Edit** button (`PencilIcon`, `variant="ghost" size="sm" className="h-9"`) to `TransactionListBulkBar` before **Mark as transfer** / **Merge**. When disabled due to a selected `transfer`, render the `<Button>` directly inside `IconTooltip` with `focusableWhenDisabled` and `aria-disabled:opacity-50 aria-disabled:hover:bg-transparent` (matching `TransactionInspectorDrawer`) showing `"Bulk edit is unavailable when transfers are selected."` (KTD7).
  5. Dynamically import `BulkEditTransactionsDialog` via `next/dynamic` and lazy-mount it with `useHasOpened(Boolean(bulkEditSession))` in `TransactionLedgerDialogs`, passing `handleSelectionMutationSuccess` as `onSuccess` so saving clears selection and restores the filter toolbar (R9). Pass the snapshotted `mergeSession` to `ManualMergeDialog`.
- **Patterns to follow:** `components/transactions/transactions-view.tsx` (`transferTargets` snapshotting), `components/transactions/transactions-view-sections.tsx` (`SkippedTabPanel` explicit props), `components/transactions/transaction-inspector-drawer.tsx` (`focusableWhenDisabled`), `components/transactions/transaction-ledger-dialogs.tsx` (`dynamic` + `useHasOpened` + `handleSelectionMutationSuccess`), `components/transactions/add-transaction-dialog.tsx` (`TagMultiSelect` without `draftTagNames` and `tagCreatePending` guard).
- **Test scenarios:**
  - Opening Bulk edit or Merge captures a stable snapshot of selected transactions and produces a fresh `sessionKey` on every open (including Cancel → Reopen on the exact same selection).
  - Bulk bar disables **Edit** whenever any selected transaction is `transfer`, enables **Edit** for `>= 1` non-transfer rows (expenses and/or income), and stays disabled while `isMarkingReviewed || isDeleting`.
  - Bulk edit `onSuccess` invokes `onClearSelection` and `onClearActiveUndo`, restoring `TransactionListDefaultToolbar`.
- **Verification:** `bun test`, `bun run typecheck`, `bun run lint` (`eslint && bunx fallow audit`), and `bun run build` all pass, with `transactions-view.tsx` under 500 lines and zero circular imports or unreferenced files.

---

## Verification Contract

| Gate | Command | Applies to | Pass signal |
| --- | --- | --- | --- |
| Type generation parity | `bun run generate:types && bun run check:types` | U1, U2 | Zero diff against committed `lib/api/types.generated.ts` |
| Go domain & generator tests | `go test -count=1 ./internal/... ./cmd/...` | U1, U2 | All packages pass (never run root `go test ./...` due to bracketed `app/api/**/[id]` dirs) |
| Go API route vetting | `while IFS= read -r f; do go vet "$f" || exit 1; done < <(find app/api -name 'route.go' | sort)` | U1, U2 | Every `route.go` exits 0 |
| TypeScript unit tests | `bun test` | U3, U4, U5, U6 | All unit tests pass |
| TypeScript typecheck | `bun run typecheck` | U3, U4, U5, U6 | `tsc --noEmit` exits 0 |
| Lint & Fallow quality gate | `bun run lint` (and `bunx fallow audit --format json --quiet --explain --gate-marker agent` before commits) | U3, U4, U5, U6 | ESLint exits 0 and Fallow audit verdict is `pass` (no `CC >= 5`, no file > 500 lines, no dead exports, no complexity suppressions) |
| Production Next.js + `goRoutes` build | `bun run build` | All units (final gate) | Next.js build and Go route compilation succeed |

---

## Definition of Done

- Every requirement `R1`–`R12` and acceptance example `AE1`–`AE4` is satisfied with automated tests covering backend invariants and pure frontend logic.
- All seven gates in the Verification Contract pass on the final working tree with zero Fallow suppressions or unused exports.
- `CONCEPTS.md` reflects relaxed cross-account **Combine** semantics, and `lib/api/types.generated.ts` matches Go structs.
- No abandoned experimental helpers, dead `draftTagNames` wiring in Bulk edit, or leftover debug code remain in the diff.
- Manual desktop browser smoke check on `/transactions` confirms: (1) disabled **Edit** tooltip on transfer selection, (2) Bulk edit with untouched Tags + dirty Account/Category, (3) Bulk edit with differing-tags sync toggle + inline new tag creation, (4) cross-account Duplicate merge and Combine mismatch banners + surviving Account picker, (5) Confirmed/Provisional grouping and badges in closed and open triggers across all five editing pickers, and (6) non-blocking `/accounts` toast link when a provisional account is emptied.
