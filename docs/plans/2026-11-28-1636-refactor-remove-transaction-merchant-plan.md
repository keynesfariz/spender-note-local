---
title: Remove Transaction Merchant Column - Plan
type: refactor
date: 2026-11-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Remove Transaction Merchant Column - Plan

## Goal Capsule

- **Objective:** Give each transaction one title field across the app, surface monthly spending by tag on the dashboard, and let Magic enrichment refine a transaction using its saved title, category, and tags alongside source emails — without losing any existing transaction titles or attached email/tag links.
- **Means:** Single-PR cutover dropping `transactions.merchant` via a foreign-key-safe SQLite table rebuild while promoting `transactions.remark` to `NOT NULL` (KTD1), computing `byTag` in a separate batch query to avoid join fan-out (KTD2), passing saved transaction context into Magic enrichment (KTD3), and regenerating shared API types across Go and TypeScript (KTD7).
- **Authority hierarchy:** Product Contract requirements (`R1`–`R15`) govern user-facing behavior; Key Technical Decisions (`KTD1`–`KTD7`) govern technical mechanisms within those constraints; Implementation Units (`U1`–`U6`) execute without overriding either.
- **Execution profile:** Single pull request (`U1` through `U6`) landing schema migration, Go backend, generated TS types, and React UI together so the co-deployed local app stays buildable and type-safe throughout.
- **Stop conditions:** Stop and hand back if migrating a copy of live `data/spender.db` fails `PRAGMA foreign_key_check`, loses any row in `transactions`, `transaction_sources`, or `transaction_tags`, or leaves any blank `remark`.
- **Handoff:** `ce-work` implements `U1`–`U6` in dependency order and verifies all gates in the Verification Contract before declaring done.

---

## Product Contract

### Summary

Remove the `merchant` field from transactions across storage, sync, manual import, search, Magic enrichment, and the UI, making `remark` the single required transaction title while preserving every existing transaction's displayed title. Replace the dashboard's **Expenses by merchant** card with **Expenses by tag** (including an **Untagged** row), update Magic enrichment to drop merchant output while reading each selected transaction's saved remark, category, and tags alongside its source emails and past remark examples, and leave raw Gmail extraction metadata (`email_extractions.merchant_raw`) intact.

### Problem Frame

Transactions currently carry both a required `merchant` column and a nullable `remark` column introduced later for personalized display titles. Keeping both fields duplicates transaction titles across forms and code paths, adds a separate "Merchant for reports" concept during review and manual import, and powers a dashboard merchant breakdown that produces noisy, unhelpful groupings. Meanwhile, Magic enrichment asks the LLM to output a separate merchant string while ignoring the transaction's already-saved remark, category, and tags.

### Key Decisions

- **Remove `transactions.merchant` completely and promote `remark` as the sole title** (session-settled: user-directed — chosen over keeping `merchant` alongside `remark`: eliminates duplicated titles, form/import clutter, and noisy merchant reporting). Governs R1, R2, R3, R4, R5, R6.
- **Replace the dashboard merchant breakdown with Expenses by tag including an Untagged row** (session-settled: user-directed — chosen over removing the card or grouping by remark, and chosen with an Untagged row over tagged-only or top-10 cap to match Unassigned in Expenses by account). Governs R7, R8, R9.
- **Keep `email_extractions.merchant_raw` untouched as raw email-extraction metadata** (session-settled: user-approved — chosen over renaming or dropping `merchant_raw`: preserves Gmail extraction input for seeding `transactions.remark` and labeling Ghost/Ignored triage emails). Governs R14, R15.
- **Drop merchant from Magic enrichment and pass each selected transaction's current remark, category, and tags alongside source emails, libraries, and past remark examples** (session-settled: user-directed — chosen over keeping current inputs without target transaction fields or removing past remark-example learning). Governs R10, R11, R12, R13.
- **Ship removal, dashboard tag breakdown, and Magic enrichment context together in one cutover** (session-settled: user-directed — chosen over deferring the dashboard replacement or Magic input changes). Governs R1, R7, R10.

### Requirements

**Transaction title and storage**

- R1. Remove the `merchant` column from `transactions` and every transaction API payload, generated type, form field, search predicate, and list/inspector display path that depends on it.
- R2. Promote `transactions.remark` to a required non-blank string (`NOT NULL` with non-whitespace enforcement), backfilling every existing row with a missing or blank `remark` from its existing `merchant` value (falling back to `"Unknown"` if both are blank) before dropping `merchant`.
- R3. Enforce consistent remark validation and defaults across write paths: reject blank remarks on expenses (manual add, edit, Combine, and manual import), default blank income remarks to `"Income"`, set transfer remarks to `"Transfer"` or `"Credit card payment"` (resetting `remark_user_edited` to false), and fall back to `"Unknown"` when Gmail sync, split, or triage promotion has neither `merchant_raw` nor an email subject.
- R4. Preserve user-edited remarks during automatic Gmail source recomputation: when a later email attaches to a Gmail transaction without `manual_override`, update `remark` from the winning source's trimmed `merchant_raw` (falling back to `"Unknown"`) only if `remark_user_edited` is false, while still recomputing account, amount, currency, timestamp, and category.
- R5. Update transaction list search to match `remark` and `note` only, updating the search placeholder copy accordingly.
- R6. Switch manual import cleanly to `"remark"` in the generated LLM prompt, JSON parser, preview table, and import API payload with no legacy `"merchant"` compatibility alias.

**Dashboard spending breakdown**

- R7. Replace the dashboard's **Expenses by merchant** card and `byMerchant` summary field with **Expenses by tag** (`byTag`) using the same local-currency, expense-only scope and active category/tag filter rules as Category and Account breakdowns.
- R8. Attribute each local-currency expense with one or more tags at its full amount to every attached tag, and roll local-currency expenses with zero tags into a synthetic **Untagged** row (keyed separately from user tag IDs so a user tag named `"Untagged"` never collides).
- R9. List all matching tag rows sorted by total spending descending then label ascending with no top-10 cap, matching Category and Account breakdowns.

**Magic enrichment**

- R10. Remove `merchant` from the Magic enrichment prompt, JSON schema, validation, API response preview, and UI change summary (`"Merchant for reports"`), requiring a non-blank `remark` from the LLM instead.
- R11. Pass each selected transaction's saved `remark`, `category`, and `tags` to the Magic enrichment LLM alongside attached source emails, category/tag libraries, and past user-edited remark examples, including all selected transactions when Magic runs in Combine (even mixed manual and Gmail rows).
- R12. Match past user-edited remark examples against incoming source email text using `remark` (taking the prefix before `": "` when present, otherwise the full remark) instead of `merchant`, skipping remarks shorter than 3 trimmed characters to prevent noisy substring matches.
- R13. Apply Magic enrichment's returned `remark` into the unsaved draft for user review on both Inspector and Combine even when the transaction already had `remark_user_edited = true`, marking the draft remark as non-user-edited unless the user edits it afterward.

**Preserved email extraction boundaries**

- R14. Keep `email_extractions.merchant_raw`, Gmail extraction LLM prompt/schema (`RawExtraction.Merchant`), and Ghost/Ignored triage display and search unchanged as raw email-extraction metadata.
- R15. Keep the Settings Gmail sender role-hint label `"Merchant receipt"` unchanged because it describes the `receipt` email role hint rather than `transactions.merchant`.

### Acceptance Examples

- AE1. Covers R2, R14.
  - **Given:** A v1 SQLite database containing transactions with `NULL`/blank `remark` and non-empty `merchant`, transactions with user-edited `remark`, plus linked rows in `transaction_sources`, `transaction_tags`, and `transfer_requests`.
  - **When:** `OpenDatabase` runs migration v2.
  - **Then:** `transactions` has no `merchant` column, `remark` is `NOT NULL`, blank-remark rows inherit their prior `merchant` title, user-edited remarks stay intact, zero rows are lost or nulled in child tables, all 6 indexes exist, and `PRAGMA foreign_key_check` returns zero rows.
- AE2. Covers R7, R8, R9.
  - **Given:** A spending cycle with local-currency expenses: tx A (100, tags `Work`, `Travel`), tx B (50, no tags), tx C (30, tag literally named `Untagged`), plus a transfer (200) and income (500).
  - **When:** The dashboard fetches `GetFilteredMonthlySpendingSummary`.
  - **Then:** `TotalSpentMinor` is 180 (not inflated by multi-tag fan-out), and `byTag` contains separate rows for `Work` (100, 1 tx), `Travel` (100, 1 tx), `Untagged` synthetic bucket (50, 1 tx), and user tag `Untagged` (30, 1 tx), excluding transfer and income.
- AE3. Covers R10, R11, R13.
  - **Given:** A Gmail transaction with saved `remark = "Old Custom Title"` (`remark_user_edited = true`), `category = "Food"`, `tags = ["lunch"]`, and attached receipt emails.
  - **When:** The user clicks Magic enrichment in the inspector.
  - **Then:** The enrichment prompt includes the saved remark, category, and tags plus source emails and libraries, asks for no `merchant` field, and fills the returned `preview.remark` into the unsaved draft (setting `remarkUserEdited = false` until the user edits it).
- AE4. Covers R4.
  - **Given:** An un-overridden Gmail transaction (`manual_override = 0`) with `remark_user_edited = true` and `remark = "My Custom Label"`.
  - **When:** A matching receipt email arrives and `RecomputeTransactionFromSources` runs.
  - **Then:** Amount, category, timestamp, and account recompute as usual, while `remark` remains `"My Custom Label"` and `remark_user_edited` remains true.
- AE5. Covers R3.
  - **Given:** A Gmail expense with `remark_user_edited = true`.
  - **When:** The user converts it into a transfer or credit card payment.
  - **Then:** `remark` updates to `"Transfer"` or `"Credit card payment"` and `remark_user_edited` resets to false so it never appears as a learned remark example.
- AE6. Covers R6.
  - **Given:** Manual import JSON containing `{"merchant": "Coffee Shop", "kind": "expense", ...}` without `"remark"`.
  - **When:** `parseManualImportJson` parses the payload.
  - **Then:** The row is marked invalid with `"Remark is required."` and no `"merchant"` fallback occurs.

### Success Criteria

- Zero occurrences of `transactions.merchant`, `byMerchant`, `TransactionListItem.merchant`, `TransactionEnrichmentPreview.merchant`, or `"Merchant for reports"` remain anywhere in source code, generated types, or tests outside preserved `email_extractions.merchant_raw`, `gmail-senders-tab.tsx`, and historical `docs/`.
- Migrating a copy of live `data/spender.db` from schema v1 to v2 succeeds cleanly with zero lost child rows (`transaction_sources`, `transaction_tags`, `transfer_requests`), zero blank remarks, and an empty `PRAGMA foreign_key_check`.
- All Go tests, per-file `go vet` checks on `app/api/**/route.go`, TypeScript tests, generated-type checks, typecheck, lint, and full `bun run build` pass cleanly.

### Scope Boundaries

**Out of scope**

- Renaming or removing `email_extractions.merchant_raw` or changing the Gmail extraction prompt's `"merchant"` key (`internal/llm/prompt.go`, `triage.go`, `skipped-transactions-list.tsx`, `triage-rules-tab.tsx`).
- Renaming the Settings sender role-hint display label `"Merchant receipt"` (`components/settings/gmail-senders-tab.tsx`).
- Retroactively editing historical plans, ideation notes, or solution docs under `docs/`.

**Considered and not built**

- **Legacy `"merchant"` JSON fallback alias in manual import:** Not built because prompts are generated fresh per import and keeping a silent alias leaves dead `merchant` code paths that conflict with complete removal; revisit only if external automated import pipelines are added later.
- **Sending unsaved client draft edits into `POST /api/transactions/enrich`:** Not built because Magic enrichment already keys off saved DB state via `{ transactionIds }` and keeping the endpoint payload unchanged avoids client/server draft-sync drift; revisit only if users frequently want Magic to iterate on unsaved keystrokes before saving.
- **UI footnote explaining why `byTag` rows can sum above total spending:** Not built because tag breakdowns inherently allow multi-tag overlap and adding extra card chrome was not requested; revisit if user confusion appears in practice.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Foreign-key-safe SQLite table-rebuild support in `sqliteMigrateDriver.Run` (`internal/db/migrate_driver.go`).** SQLite cannot alter a `STRICT` column to `NOT NULL` in place, and `PRAGMA foreign_keys = OFF` is a silent no-op inside an active transaction. `OpenDatabase` already enforces `SetMaxOpenConns(1)` and serializes cross-process startups via `withMigrationLock` (`flock`), so `sqliteMigrateDriver.Run` will acquire a pinned `*sql.Conn`, execute `PRAGMA foreign_keys = OFF` outside the transaction, register LIFO `defer` cleanup (`conn.Close()`, then `PRAGMA foreign_keys = ON`, then uncommitted `ROLLBACK` so rollback always finishes before foreign keys re-enable), run `BEGIN IMMEDIATE` + migration SQL + `PRAGMA foreign_key_check` (scanning and closing `*sql.Rows` before `COMMIT`, rolling back if any violation exists), and `COMMIT`. The up migration (`000002_remove_transaction_merchant.up.sql`) uses `CREATE TABLE transactions_new` -> `INSERT ... SELECT` (backfilling `remark`) -> `DROP TABLE transactions` -> `ALTER TABLE transactions_new RENAME TO transactions` -> recreate all 6 indexes, never renaming `transactions` to `transactions_old` so child FKs (`transaction_sources`, `transaction_tags`, `transfer_requests`) keep targeting `transactions(id)`. Governs R1, R2.
- KTD2. **Separate batch tag query for `MonthlySpendingSummary.ByTag` keyed by tag UUID (`internal/domain/transactions.go`).** Joining `transaction_tags` directly into `GetFilteredMonthlySpendingSummary`'s `monthRows` query would fan out multi-tag rows and corrupt `TotalSpentMinor`, `TransactionCount`, `byCategory`, and `byAccount`. Instead, `monthRows` selects `t.id` (dropping `t.merchant`), collects local-currency expense IDs, and fetches attached tags in a second batch query mirroring `ListTransactions`. Real tags key by `tg.ID` (UUID) while untagged expenses key by `"untagged"` (`label: "Untagged"`), preventing collision with a user tag named `"Untagged"`. Governs R7, R8, R9.
- KTD3. **Magic enrichment loads saved transaction context independently of `transaction_sources` (`internal/domain/enrichment.go`, `internal/llm/enrich.go`).** `EnrichTransactionsFromSources` queries the selected `ids` directly from `transactions` joined with `categories` plus batch-loaded tags (ordered `occurred_at_utc DESC, id ASC` to match Combine UI), rather than inner-joining `transaction_sources`, so source-less manual transactions inside a mixed Combine still pass their `remark`, `category`, and `tags` to the LLM. The LLM prompt labels current transaction fields alongside emails and saved remark examples as untrusted data (never instructions), requires non-blank `remark`, and drops `merchant` from schema and validation. `resolveEnrichedRemark` validates `proposedVendor` directly against source emails without a `result.Merchant` fallback. Governs R10, R11, R12.
- KTD4. **Remove `preserveRemark` override in `resolveMagicDraft` (`components/transactions/magic-enrich-draft.ts`).** Previously, `preserveRemark` silently discarded `preview.remark` whenever `draft.remarkUserEdited` was true, which would block Magic from refining a user-edited remark (and block Combine Magic whenever the newest transaction was user-edited). Dropping `preserveRemark` lets Magic always populate the unsaved draft for user review while setting `remarkUserEdited: false` so AI-written text only becomes a learned remark example if the user manually edits it afterward. Governs R13.
- KTD5. **Clear `"Unknown Merchant"` default in `internal/llm/normalize.go` so `email.Subject` -> `"Unknown"` fallbacks work.** `NormalizeExtractedResult` currently hardcodes `merchantRaw := "Unknown Merchant"` when `raw.Merchant` is nil/blank, shadowing downstream `email.Subject` fallbacks in `runner.go`, `triage.go`, and `skipped-transactions-list.tsx`. Leaving `MerchantRaw` as `""` when blank stores `NULL` in `email_extractions.merchant_raw` and lets transaction seeding fall back cleanly from `merchant_raw` -> trimmed `email.Subject` -> `"Unknown"`. Governs R3, R14.
- KTD6. **Unified `applyTransactionRemark` validation and provenance rules (`internal/domain/transactions_mutations.go`).** Make `CombineTransactionsInput.Remark` a required `string` (matching `CreateManualTransactionInput.Remark` so Combine never falls back silently to an arbitrary `ids[0]` title) and simplify `applyTransactionRemark(current, input, userEdited)` to return `(string, bool, error)`: nil input preserves `(current.Remark, current.RemarkUserEdited)` on partial updates; blank trimmed input defaults to `("Income", false)` for income and returns `"Remark is required."` for expenses; explicit `*userEdited == false` (e.g., accepting a Magic draft) resets `remark_user_edited` to false even on a previously edited transaction; unchanged text with nil `userEdited` preserves existing provenance; manual create and manual import continue setting `RemarkUserEdited: false` so non-Gmail entries do not pollute Gmail remark examples. Governs R2, R3.
- KTD7. **Single-source TypeScript regeneration via `cmd/gen-ts-types`.** After Go domain structs drop `Merchant` / `ByMerchant` and add `ByTag` + non-null `Remark`, run `bun run generate:types` to update `lib/api/types.generated.ts` and enforce parity via `bun run check:types` and `cmd/gen-ts-types/main_test.go`. Governs R1, R7, R10.

### High-Level Technical Design

**1. Foreign-Key-Safe SQLite Migration v2 Lifecycle (`KTD1`)**

```mermaid
flowchart TB
  A[OpenDatabase acquires flock via withMigrationLock] --> B[sqliteMigrateDriver.Run pins single *sql.Conn]
  B --> C[PRAGMA foreign_keys = OFF outside tx + defer ON]
  C --> D[BEGIN IMMEDIATE]
  D --> E[CREATE TABLE transactions_new STRICT without merchant, remark NOT NULL CHECK trim > 0]
  E --> F[INSERT SELECT backfilling remark from remark -> merchant -> Unknown]
  F --> G[DROP TABLE transactions + RENAME transactions_new TO transactions]
  G --> H[Recreate all 6 indexes on transactions]
  H --> I{PRAGMA foreign_key_check returns 0 rows?}
  I -->|yes| J[COMMIT]
  I -->|no| K[ROLLBACK and return error]
  J --> L[defer restores PRAGMA foreign_keys = ON]
  K --> L
```

**2. Cross-Layer Cutover Data Flow (`KTD2`–`KTD7`)**

```mermaid
flowchart TB
  subgraph Storage["SQLite (U1)"]
    EE[email_extractions.merchant_raw preserved]
    TX[transactions.remark NOT NULL, no merchant]
    TT[transaction_tags + tags]
  end

  subgraph Backend["Go Domain & LLM (U2, U3, U4)"]
    SYNC[Sync / Split / Recompute / Triage]
    DASH[GetFilteredMonthlySpendingSummary -> byTag + Untagged]
    MUT[Mutations / Import / Transfers -> remark]
    MAGIC[EnrichTransactionsFromSources + llm.EnrichTransaction]
  end

  subgraph Contract["Shared Types (U5)"]
    GEN[cmd/gen-ts-types -> lib/api/types.generated.ts]
    API[lib/api/transactions.ts + inspector-patch]
  end

  subgraph UI["Next.js React UI (U6)"]
    BP[BreakdownPanels: Expenses by tag]
    FORMS[Inspector / Combine / Add / List / Filters]
    IMP[Manual Import prompt, parser, preview table]
  end

  EE -->|seeds unedited remark| SYNC
  SYNC --> TX
  MUT --> TX
  TX --> DASH
  TT -->|separate batch query| DASH
  TX -->|saved remark, category, tags| MAGIC
  TT --> MAGIC
  DASH --> GEN
  MUT --> GEN
  MAGIC --> GEN
  GEN --> API
  API --> BP
  API --> FORMS
  API --> IMP
```

### System-Wide Impact

- **Live local database (`data/spender.db`):** Contains 129 transactions (49 with `NULL`/blank `remark`), 200 `transaction_sources` rows, and 140 `transaction_tags` rows at schema version 1. Migration v2 runs automatically on first boot under `flock` serialization; KTD1 ensures zero cascade-deletes and zero lost titles.
- **API & generated type contract:** Breaking internal contract change across `GET /api/spending/summary` (`byMerchant` -> `byTag`), `GET/POST/PATCH /api/transactions*` (`merchant` removed, `remark` non-null string), `POST /api/transactions/import` (`merchant` -> `remark`), and `POST /api/transactions/enrich` (`merchant` removed). `app/api/**/route.go` handlers are thin pass-throughs and require no manual field edits, but must be verified with per-file `go vet` and `bun run build`.
- **Magic enrichment & inspector UI invariants:** Must preserve the two-way `tagCreatePending` concurrency guard (`docs/solutions/ui-bugs/magic-enrichment-drops-pending-tag-selection.md`), `useTransactionReview` selection object-reference identity (`docs/solutions/ui-bugs/review-selection-reference-drift-locks-inspector-actions.md`), and manual-import pending file-read guard (`docs/solutions/ui-bugs/manual-import-stale-draft-during-file-read.md`).

### Risks and Dependencies

| Risk | Severity | Mitigation |
|---|---|---|
| `DROP TABLE transactions` with `PRAGMA foreign_keys = ON` cascade-deletes `transaction_sources` (200 rows) and `transaction_tags` (140 rows) | Critical | Execute `PRAGMA foreign_keys = OFF` outside the tx on a pinned `*sql.Conn`, check `PRAGMA foreign_key_check` rows before `COMMIT`, restore `ON` in `defer`, and prove on a file-backed v1->v2 migration test in `internal/db/db_test.go` (KTD1). |
| Multi-tag `LEFT JOIN` inside `GetFilteredMonthlySpendingSummary` double-counts `TotalSpentMinor`, `byCategory`, and `byAccount` | High | Query `transaction_tags` in a second batch query over local-currency expense IDs (KTD2) and assert totals under multi-tag fixtures. |
| `resolveEnrichedRemark` loses `result.Merchant` fallback when LLM returns literal `Service: [vendor]` | Medium | Validate `proposedVendor` against source emails, collapse to `Service` if literal `[vendor]` or ungrounded, and update enrichment tests accordingly (KTD3). |
| Missing `strings.TrimSpace` on `email_extractions.merchant_raw` violates `CHECK (length(trim(remark)) > 0)` | Medium | Trim `MerchantRaw` before non-empty checks in `extraction.go`, `runner.go`, and `triage.go`, falling back to trimmed `email.Subject` then `"Unknown"`. |
| Bare `go test ./...` / `go vet ./...` fails on Next.js bracket route directories (`app/api/transactions/[id]`) | Low | Follow `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md` using `go test -count=1 ./internal/... ./cmd/...` and per-file `go vet` over `app/api/**/route.go`. |

### Sources and Research

- `internal/db/db.go`, `internal/db/migrate_driver.go`, `internal/db/models.go`, `internal/db/migrations/000001_baseline.up.sql` — live SQLite migration stack, `STRICT` schema, 6 indexes, and FK constraints.
- `internal/domain/transactions.go`, `transactions_mutations.go`, `transactions_import.go`, `transfers.go`, `extraction.go`, `enrichment.go`, `triage.go` — backend read/write/enrichment paths.
- `internal/llm/enrich.go`, `internal/llm/normalize.go`, `internal/syncrunner/runner.go` — Magic LLM schema, extraction normalization, and sync seeding.
- `cmd/gen-ts-types/main.go`, `lib/api/transactions.ts`, `lib/transaction-inspector-patch.ts`, `lib/manual-import.ts`, `components/dashboard/breakdown-panels.tsx`, `components/transactions/*`, `components/import/*` — shared types and UI callers.
- `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md` — SQLite `STRICT` table-rebuild discipline under Next.js `goRoutes`.
- `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md` — Go test/vet command rules for bracket directories.
- `docs/solutions/ui-bugs/magic-enrichment-drops-pending-tag-selection.md`, `docs/solutions/ui-bugs/review-selection-reference-drift-locks-inspector-actions.md`, `docs/solutions/ui-bugs/manual-import-stale-draft-during-file-read.md`, `docs/solutions/design-patterns/inventory-fields-before-sharing-create-edit-forms.md` — frontend concurrency, selection identity, and form invariants.

---

## Implementation Units

### U1. Foreign-Key-Safe SQLite Migration Driver, v2 Schema Migration, and GORM Model

- **Goal:** Drop `transactions.merchant`, promote `transactions.remark` to `NOT NULL CHECK (length(trim(remark)) > 0)` while backfilling existing titles safely without cascading FK deletes, and update `db.Transaction`.
- **Requirements:** R1, R2, R14.
- **Dependencies:** None.
- **Files:**
  - Modify: `internal/db/migrate_driver.go`
  - Create: `internal/db/migrations/000002_remove_transaction_merchant.up.sql`
  - Create: `internal/db/migrations/000002_remove_transaction_merchant.down.sql`
  - Modify: `internal/db/models.go`
  - Test: `internal/db/db_test.go` (catches real file-backed SQLite migration, FK preservation, index recreation, and reopen idempotency; misses domain-layer SQL queries)
- **Approach:**
  1. Update `sqliteMigrateDriver.Run` per KTD1 to pin a `*sql.Conn`, run `PRAGMA foreign_keys = OFF` outside the transaction, register LIFO `defer` cleanup (`conn.Close()`, then `PRAGMA foreign_keys = ON`, then uncommitted `ROLLBACK` so rollback finishes before foreign keys re-enable), execute `BEGIN IMMEDIATE` + migration SQL, query `PRAGMA foreign_key_check` (scanning and closing `*sql.Rows` before `COMMIT` or `ROLLBACK`), roll back with an error if any violation row exists, and `COMMIT`.
  2. Author `000002_remove_transaction_merchant.up.sql` rebuilding `transactions` per KTD1 (preserving all `STRICT` and inline `CHECK` constraints, backfilling `remark` via `COALESCE(NULLIF(trim(remark), ''), NULLIF(trim(merchant), ''), 'Unknown')`, dropping `transactions`, renaming `transactions_new` to `transactions`, and recreating all 6 indexes: `idx_transactions_occurred`, `idx_transactions_account_occurred`, `idx_transactions_occurred_reviewed`, `idx_transactions_destination_account`, `idx_transactions_currency_occurred`, `idx_transactions_category_occurred`).
  3. Author `000002_remove_transaction_merchant.down.sql` rebuilding `transactions` back to v1 shape (`merchant TEXT NOT NULL` backfilled from `remark`, nullable `remark TEXT`, all 6 indexes).
  4. Update `db.Transaction` in `internal/db/models.go` to drop `Merchant` and change `Remark *string` to `Remark string` (`gorm:"column:remark;not null" json:"remark"`), leaving `EmailExtraction.MerchantRaw` untouched.
- **Execution note:** Implement and verify the file-backed v1->v2 migration test first before editing downstream domain packages so schema invariants are locked in.
- **Patterns to follow:** `internal/db/migrations/000001_baseline.up.sql`, `internal/db/db_test.go`, `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md`.
- **Test scenarios:**
  - Covers AE1. Seed a real temp-file v1 DB with rows having `remark = NULL`, `remark = "   "`, and user-edited `remark`, plus linked rows in `transaction_sources`, `transaction_tags`, and `transfer_requests`; open with `OpenDatabase` and verify v2 schema version, backfilled non-empty remarks, preserved user-edited remark, intact child row counts, zero `PRAGMA foreign_key_check` rows, `PRAGMA foreign_keys = 1` restored, and all 6 indexes present.
  - Reopen the migrated temp-file DB a second time and verify idempotent no-op startup.
  - Attempt to insert a transaction with empty or whitespace-only `remark` and verify SQLite rejects it via the `CHECK` constraint.
  - Exercise down migration v2->v1 on a temp-file DB and verify `merchant` is restored from `remark` with child FKs intact.
- **Verification:** `internal/db` tests pass with v2 schema assertions and zero FK violations on file-backed upgrade and reopen.

### U2. Backend Transactions Core, Dashboard `byTag`, Search, Mutations, Import, and Transfers

- **Goal:** Remove `merchant` from transaction listing, search, manual create/edit/combine, manual import, and transfers, and replace `MonthlySpendingSummary.ByMerchant` with `ByTag` (including `Untagged`).
- **Requirements:** R1, R2, R3, R5, R6, R7, R8, R9.
- **Dependencies:** U1.
- **Files:**
  - Modify: `internal/domain/transactions.go`
  - Modify: `internal/domain/transactions_mutations.go`
  - Modify: `internal/domain/transactions_import.go`
  - Modify: `internal/domain/transfers.go`
  - Test: `internal/domain/transactions_test.go`, `internal/domain/transactions_filters_test.go`, `internal/domain/transactions_import_test.go`, `internal/domain/transfers_test.go`, `internal/domain/accounts_test.go`, `internal/domain/categories_tags_test.go`, `internal/domain/transaction_inspector_test.go` (catches SQL queries, validation, provenance, and aggregation math; misses UI rendering)
- **Approach:**
  1. In `internal/domain/transactions.go`, replace `MonthlySpendingSummary.ByMerchant` with `ByTag` (`json:"byTag"`), implement batch tag aggregation per KTD2 (including synthetic `{ Key: "untagged", Label: "Untagged" }` and UUID-keyed real tags with no top-10 cap), remove `Merchant` and make `Remark` non-pointer `string` on `TransactionListItem` and `transactionLedgerRow`, and update `listTransactionsAt` search to match `t.remark` and `t.note` only.
  2. In `internal/domain/transactions_mutations.go`, switch `CreateManualTransactionInput` and `CombineTransactionsInput` from `Merchant string` to `Remark string`, remove `Merchant` from `UpdateTransactionInput`, and update `applyTransactionRemark` plus create/update/combine validation per KTD6 (rejecting missing or blank remark on Combine before calling `applyTransactionRemark`).
  3. In `internal/domain/transactions_import.go`, replace `ImportManualTransactionRow.Merchant` with `Remark`, defaulting blank income to `"Income"` and rejecting blank expense rows with `"Row %d: remark is required."`.
  4. In `internal/domain/transfers.go`, write `"Transfer"` / `"Credit card payment"` to `Remark` instead of `Merchant` and reset `"remark_user_edited": false` in `saveTransferMovement`.
- **Patterns to follow:** `byAccount` `"Unassigned"` handling and `ListTransactions` batch tag query in `internal/domain/transactions.go`.
- **Test scenarios:**
  - Covers AE2. Compute `GetFilteredMonthlySpendingSummary` with multi-tag expenses, untagged expenses, a user tag literally named `"Untagged"`, income, transfers, and foreign-currency rows; verify `TotalSpentMinor`, `byCategory`, and `byAccount` are uninflated while `byTag` reports full amounts per tag, separate synthetic `"Untagged"` vs user `"Untagged"` rows, descending sort with no top-10 cap, and proper behavior under active category/tag filters.
  - Search transactions via `listTransactionsAt` by `remark` and `note`, verifying matches work with the two-column SQL predicate.
  - Create, update, combine, and manual-import expenses with blank or whitespace `remark` and verify validation rejection (`"Remark is required."` / `"Row %d: remark is required."`); repeat for income and verify `"Income"` default with `remark_user_edited = false`.
  - Update a previously user-edited transaction with explicit `RemarkUserEdited = false` (Magic accept path) and verify `remark_user_edited` clears; update only category/note with nil `Remark` and verify existing `remark` and `remark_user_edited` stay unchanged.
  - Covers AE5. Convert a user-edited Gmail expense into a transfer and a credit card payment; verify `remark` updates to `"Transfer"` / `"Credit card payment"` and `remark_user_edited` resets to false.
- **Verification:** All affected `internal/domain` unit tests pass with zero references to `transactions.merchant` or `ByMerchant`.

### U3. Extraction, Sync Runner, and Triage Seeding into `transactions.remark`

- **Goal:** Seed `transactions.remark` cleanly from `email_extractions.merchant_raw` -> `email.Subject` -> `"Unknown"` while keeping `email_extractions.merchant_raw` and Ghost/Ignored triage intact and protecting user-edited remarks during recomputation.
- **Requirements:** R1, R3, R4, R14.
- **Dependencies:** U1.
- **Files:**
  - Modify: `internal/domain/extraction.go`
  - Modify: `internal/llm/normalize.go`
  - Modify: `internal/syncrunner/runner.go`
  - Modify: `internal/domain/triage.go`
  - Test: `internal/domain/extraction_test.go`, `internal/domain/triage_test.go`, `internal/llm/extract_test.go`, `internal/syncrunner/runner_test.go`, `internal/syncrunner/sender_default_test.go`, `internal/syncrunner/triage_integration_test.go` (catches sync/split/recompute/promote seeding and fallback behavior; misses live Gmail API)
- **Approach:**
  1. Update `NormalizeExtractedResult` in `internal/llm/normalize.go` per KTD5 so blank/nil `raw.Merchant` produces `MerchantRaw = ""` instead of `"Unknown Merchant"`.
  2. Update `SaveExtractedTransactionInTx`, `SplitTransactionSource`, and `RecomputeTransactionFromSources` in `internal/domain/extraction.go` to preserve `email_extractions.merchant_raw` while seeding `transactions.remark` (`RemarkUserEdited: false`): select `re.subject` in both `SplitTransactionSource` and `RecomputeTransactionFromSources`, resolving `remark` in order from trimmed `merchant_raw` -> trimmed `re.subject` -> `"Unknown"` (and in `SaveExtractedTransactionInTx`, trimmed `MerchantRaw` -> `"Unknown"`).
  3. In `RecomputeTransactionFromSources`, select `remark_user_edited` alongside `manual_override`; when `manual_override == 0`, recompute financial/account/category fields and update `remark` only when `remark_user_edited == 0` (per R4).
  4. Update fallback strings in `internal/syncrunner/runner.go` and `internal/domain/triage.go` from `"Unknown Merchant"` to `"Unknown"` when seeding transactions, keeping `GhostRowItem.MerchantRaw` and `IgnoredEmailItem.MerchantRaw` unchanged.
- **Patterns to follow:** Existing `manual_override` handling in `internal/domain/extraction.go` and triage promotion flow in `internal/domain/triage.go`.
- **Test scenarios:**
  - Sync or promote an email where LLM returns nil/blank `merchant` and subject is `"Payment Notice"`; verify `email_extractions.merchant_raw` is `NULL` and `transactions.remark` is `"Payment Notice"`, and when subject is also blank, `transactions.remark` is `"Unknown"`.
  - Covers AE4. Run `RecomputeTransactionFromSources` on a `manual_override = 0, remark_user_edited = true` transaction when a receipt email with a different `merchant_raw` attaches; verify amount/category/account update while `remark` and `remark_user_edited` stay unchanged.
  - Run `RecomputeTransactionFromSources` on a `manual_override = 0, remark_user_edited = false` transaction when a receipt attaches; verify `remark` updates to the receipt's trimmed `merchant_raw` -> trimmed `re.subject` -> `"Unknown"`, preserving subject-seeded remarks when `merchant_raw` is NULL.
  - Split a transaction source and verify the newly created transaction receives trimmed `merchant_raw` -> trimmed `re.subject` -> `"Unknown"` as its `remark` with `remark_user_edited = false`.
- **Verification:** Extraction, LLM normalization, triage, and syncrunner tests pass while Ghost/Ignored triage continues displaying `merchant_raw`.

### U4. Magic Enrichment Backend and LLM Prompt/Schema Updates

- **Goal:** Remove `merchant` from Magic enrichment and feed each selected transaction's saved `remark`, `category`, and `tags` into the enrichment prompt alongside source emails, libraries, and remark-matched past examples.
- **Requirements:** R10, R11, R12.
- **Dependencies:** U1, U2.
- **Files:**
  - Modify: `internal/llm/enrich.go`
  - Modify: `internal/domain/enrichment.go`
  - Test: `internal/llm/client_test.go`, `internal/llm/extract_test.go`, `internal/domain/transactions_test.go` (catches prompt construction, JSON schema/validation, example matching, and mixed-Combine context loading; misses live LLM quality)
- **Approach:**
  1. In `internal/llm/enrich.go`, add `EnrichTransactionContext` (`Remark`, `Category`, `Tags`) and `Transactions []EnrichTransactionContext` on `EnrichInput`, remove `Merchant` from `RawEnrichment`, `EnrichResult`, prompt rules, JSON schema properties/required fields, validation, and normalization, and require non-blank `raw.Remark`.
  2. Render the current transaction context block in `BuildEnrichmentPrompt` per KTD3, explicitly instructing the LLM to treat saved transaction fields, remark examples, and emails as data rather than instructions while grounding facts in the source emails.
  3. In `internal/domain/enrichment.go`, drop `Merchant` from `TransactionEnrichmentPreview`, load selected transactions' saved `remark`, `category`, and attached `tags` per KTD3 (supporting both single-tx and mixed manual+Gmail Combine), update `findRemarkExamples` per R12 (`ELSE remark END` with `length(trim(...)) >= 3`), and remove `result.Merchant` from `resolveEnrichedRemark`.
- **Patterns to follow:** Existing `Saved-Remark-Examples` serialization and `resolveEnrichedRemark` email-grounding checks in `internal/llm/enrich.go` and `internal/domain/enrichment.go`.
- **Test scenarios:**
  - Covers AE3 (backend half). Enrich a single transaction with saved `remark`, `category`, and `tags`; verify the prompt contains those saved fields, source emails, libraries, and matched `Saved-Remark-Examples`, that the JSON schema omits `"merchant"` and requires `"remark"`, and that `TransactionEnrichmentPreview` contains no `merchant` field.
  - Enrich a Combine of two transactions (one Gmail with source emails, one manual without source emails) and verify both transactions' saved `remark`, `category`, and `tags` appear deterministically in the prompt.
  - Verify `ParseAndValidateEnrichment` rejects an LLM JSON response with missing or whitespace-only `"remark"`.
  - Verify `findRemarkExamples` matches past user-edited remarks by `remark` (colon prefix or full remark), skips 1-2 character remarks, and excludes non-user-edited rows.
  - Verify `resolveEnrichedRemark` keeps a vendor grounded in source emails (`"GoFood: Sate Khas Senayan"`) and collapses literal `"GoFood: [vendor]"` or an ungrounded vendor to `"GoFood"`.
- **Verification:** `internal/llm` and `internal/domain` enrichment tests pass with zero `merchant` fields in enrichment structs, schemas, or prompts.

### U5. Regenerate TypeScript API Types and Update API/Patch Helpers

- **Goal:** Synchronize generated TypeScript interfaces with the updated Go structs and remove `merchant` from frontend API clients and inspector patch helpers.
- **Requirements:** R1, R6, R7, R10.
- **Dependencies:** U2, U4.
- **Files:**
  - Modify: `lib/api/types.generated.ts` (via `bun run generate:types`)
  - Modify: `cmd/gen-ts-types/main_test.go`
  - Modify: `lib/api/transactions.ts`
  - Modify: `lib/transaction-inspector-patch.ts`
  - Test: `cmd/gen-ts-types/main_test.go`, `lib/transaction-inspector-patch.test.ts` (catches Go-to-TS contract drift and patch serialization; misses component wiring)
- **Approach:**
  1. Run `bun run generate:types` per KTD7 so `lib/api/types.generated.ts` reflects `MonthlySpendingSummary.byTag`, non-null `TransactionListItem.remark` without `merchant`, and `TransactionEnrichmentPreview` without `merchant`.
  2. Update `cmd/gen-ts-types/main_test.go` to assert `remark: string` and absence of `merchant: string` on generated transaction/enrichment types.
  3. Update `lib/api/transactions.ts` to replace `merchant` with `remark` in `addManualTransactionApi` and `ImportManualTransactionRowInput`, and remove `merchant` from `updateTransactionApi` and `combineTransactionsApi`.
  4. Update `lib/transaction-inspector-patch.ts` to remove `"merchant"` from `InspectorDraftField` and patch output, simplifying `saveRemark` to `edits.has("remark")`, and add a synchronous expense blank-remark guard (`if (!isIncome && saveRemark && !remark.trim()) throw new Error("Remark is required.")`) so Note-tab saves and whitespace inputs cannot bypass validation via `formNoValidate`.
- **Patterns to follow:** `cmd/gen-ts-types/main.go` codegen convention and `lib/transaction-inspector-patch.test.ts`.
- **Test scenarios:**
  - Run `cmd/gen-ts-types` tests and `bun run check:types` to prove generated types stay synchronized with Go structs.
  - Build inspector patches when remark is edited, when Magic updates remark with `remarkUserEdited = false`, when only category/tags change, and when an expense remark is cleared to blank or whitespace (expects `"Remark is required."` error); verify no `merchant` field is emitted and `remark` is sent only when edited.
- **Verification:** `cmd/gen-ts-types` tests, `bun run check:types`, and `lib/transaction-inspector-patch.test.ts` pass.

### U6. Dashboard Tag Breakdown, Manual Import, and Transaction UI Cleanup

- **Goal:** Switch the dashboard to **Expenses by tag**, switch manual import strictly to `"remark"`, update Magic draft application to always apply refined remarks, and remove all remaining `tx.merchant` UI references.
- **Requirements:** R1, R3, R5, R6, R7, R8, R9, R10, R13, R14, R15.
- **Dependencies:** U5.
- **Files:**
  - Modify: `components/dashboard/breakdown-panels.tsx`
  - Modify: `components/transactions/magic-enrich-draft.ts`
  - Modify: `components/transactions/transaction-form.tsx`
  - Modify: `components/transactions/transaction-inspector-form.tsx`
  - Modify: `components/transactions/manual-merge-dialog.tsx`
  - Modify: `components/transactions/add-transaction-dialog.tsx`
  - Modify: `components/transactions/transaction-row.tsx`
  - Modify: `components/transactions/duplicate-transaction-picker.tsx`
  - Modify: `components/transactions/transactions-view.tsx`
  - Modify: `components/transactions/transaction-list-filters.tsx`
  - Modify: `lib/manual-import.ts`
  - Modify: `components/import/import-preview-table.tsx`
  - Modify: `components/import/import-preview-row.tsx`
  - Test: `lib/manual-import.test.ts`, `components/transactions/magic-enrich-draft.test.ts` (catches prompt generation, strict `"remark"` parsing, validation errors, and Magic draft application; UI components are verified via TypeScript strict checking, ESLint, and Next.js production build)
- **Approach:**
  1. In `components/dashboard/breakdown-panels.tsx`, replace the middle card with `title="Expenses by tag"`, `emptyText="No local-currency spending by tag yet."`, and `rows={summary.byTag}`.
  2. In `components/transactions/magic-enrich-draft.ts`, drop `"Merchant for reports"` and `merchant`, and remove `preserveRemark` per KTD4 so Magic always fills `preview.remark` into the unsaved draft with `remarkUserEdited: false`.
  3. In `components/transactions/transaction-form.tsx` and `transaction-inspector-form.tsx`, drop `merchant` draft/Magic handling, replace all `tx.remark ?? tx.merchant` with `tx.remark`, enforce required non-blank remark for expenses (`required: !isIncome`, `pattern=".*\S.*"` when required, and `placeholder: isIncome ? "Optional" : "Coffee Shop"`), and preserve both the `tagCreatePending` concurrency guard and `useTransactionReview` selection identity.
  4. In `components/transactions/manual-merge-dialog.tsx`, drop `merchant` state/Magic/submit fields, replace `primary.remark ?? primary.merchant` with `primary.remark`, gate `setRemarkUserEdited(next.remarkUserEdited)` inside `if (changed.has("Remark"))` to match the inspector when Magic echoes the saved remark, require non-empty trimmed `remark` in input and `canSubmit`, and add `!remark.trim()` error handling in `handleSubmit` with inline `<FieldError>` (`"Remark is required."`) while preserving the `tagCreatePending` guard.
  5. Update `add-transaction-dialog.tsx` (validate `!remark.trim()` before mutation on expenses inside the `try` block so `setTab("details")` reveals the field and send `remark`), `transaction-row.tsx`, `duplicate-transaction-picker.tsx`, `transactions-view.tsx` (use `tx.remark`), and `transaction-list-filters.tsx` (`"Search remarks or notes..."`).
  6. Update `lib/manual-import.ts`, `import-preview-table.tsx`, and `import-preview-row.tsx` to use `"remark"` exclusively (dropping `obj.merchant` fallback per R6, updating prompt rule 6, example JSON, `"Remark is required."`, and `"Remark"` column header) while preserving the async file-read guard in `manual-import-view.tsx`.
  7. Leave `components/settings/gmail-senders-tab.tsx`, `components/settings/triage-rules-tab.tsx`, and `components/transactions/skipped-transactions-list.tsx` untouched per R14–R15.
- **Patterns to follow:** `docs/solutions/design-patterns/inventory-fields-before-sharing-create-edit-forms.md`, `docs/solutions/ui-bugs/magic-enrichment-drops-pending-tag-selection.md`, `docs/solutions/ui-bugs/review-selection-reference-drift-locks-inspector-actions.md`, `docs/solutions/ui-bugs/manual-import-stale-draft-during-file-read.md`.
- **Test scenarios:**
  - Covers AE6. Parse manual import JSON with `"remark"` for expense and income rows (valid), with blank `"remark"` on income (defaults to `"Income"`), with blank `"remark"` on expense (invalid: `"Remark is required."`), and with legacy `"merchant"` only on expense (invalid: `"Remark is required."`).
  - Verify `buildManualImportPrompt` outputs `"remark"` in extraction rules and JSON example with zero mentions of `"merchant"`.
  - Covers AE3 (draft half). Verify `resolveMagicDraft` applies `preview.remark` over a previously user-edited draft remark, sets `remarkUserEdited: false`, reports `"Remark"` in changed fields, and never emits `"Merchant for reports"`.
- **Verification:** `bun test`, `bun run typecheck`, `bun run lint`, and `bun run build` pass, and a repository-wide grep confirms zero residual `transactions.merchant` / `byMerchant` references outside preserved email-extraction and historical doc boundaries.

---

## Verification Contract

| Gate | Command | What it proves |
|---|---|---|
| Go unit & integration tests | `go test -count=1 ./internal/... ./cmd/...` | Migration v2 + FK integrity, `byTag` math, mutations, sync/recompute, Magic LLM enrichment, and TS codegen tests pass. |
| Go route handler vet | `while IFS= read -r f; do go vet "$f" || exit 1; done < <(find app/api -name 'route.go' | sort)` | All Next.js `goRoutes` handlers compile cleanly against updated domain structs. |
| Generated TS type parity | `bun run check:types` | `lib/api/types.generated.ts` exactly matches Go domain/db structs. |
| TypeScript unit tests | `bun test` | Manual import parser/prompt, inspector patch builder, and Magic enrichment draft application behave per R6, R10, and R13. |
| Static TypeScript check | `bun run typecheck` | Zero stale `.merchant` or `.byMerchant` accesses across components and hooks. |
| ESLint | `bun run lint` | Clean React/Next.js lint with no unused variables or hook violations. |
| Production build | `bun run build` | Full Next.js + `goRoutes` build compiles end-to-end. |
| Residual reference audit | `git grep -inE "merchant|byMerchant" -- ':!docs/**'` | Remaining hits are strictly limited to preserved `email_extractions.merchant_raw` paths (`extraction.go`, `triage.go`, `runner.go`, `llm/prompt.go`, `llm/normalize.go`, `models.go`, `000001_baseline`, `000002_*`, `skipped-transactions-list.tsx`, `triage-rules-tab.tsx`, `types.generated.ts` on `GhostRowItem`/`IgnoredEmailItem`, and `gmail-senders-tab.tsx` `"Merchant receipt"`), plus tests for those preserved paths. |
| Live DB dry-run migration | Run `OpenDatabase` against a temporary copy of `data/spender.db` (never mutating the original until verified) | Real 129 transactions, 200 `transaction_sources`, and 140 `transaction_tags` migrate to v2 with 0 blank remarks and 0 `PRAGMA foreign_key_check` rows. |

---

## Definition of Done

- All six units (`U1`–`U6`) are implemented in one cohesive branch/PR with no residual `transactions.merchant` or `byMerchant` references in active code or generated types.
- Every gate in the Verification Contract passes after the final edit, including a dry-run migration check on a temporary copy of `data/spender.db`.
- No abandoned-attempt code, unused compatibility shims, or temporary scratch files remain in the git working tree.
- Preserved boundaries (`email_extractions.merchant_raw`, Ghost/Ignored triage UI, and Settings `"Merchant receipt"` label) remain intact and passing tests.

---

## Deferred / Open Questions

These entries are review items left for the author and do not block implementation.

### From 2026-11-28 review

- **Expenses by tag cannot visually separate synthetic Untagged from a user tag named Untagged** — Dashboard Breakdown Panels (P2, design-lens, confidence 75)

  When a user has both untagged expenses and a user tag literally named `Untagged`, the dashboard renders two identical `Untagged` rows with different amounts and no visual distinction between them.

  Change: Update the dashboard breakdown card in `components/dashboard/breakdown-panels.tsx` to prefix user tag rows with `#` and style the synthetic `untagged` row muted to match transaction row tag badges.
