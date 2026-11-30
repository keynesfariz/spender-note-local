---
title: Email Admission Module - Plan
type: refactor
date: 2026-11-30
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Email Admission Module - Plan

## Goal Capsule

- **Objective:** Every incoming, triaged, ignored, and transfer-linked email follows one consistent admission lifecycle without silent currency-validation drift or failed promotions caused by provisional-account errors, and admission behavior can be verified directly without running sync workers.
- **Means:** Consolidate pre-LLM screening, post-LLM admission, triage/ignored promotion, skipped-payment recovery, and transfer-evidence transitions into `internal/domain/email_admission.go` using focused per-workflow functions and an opaque screening token (`KTD1`).
- **Authority hierarchy:** Product Contract requirements (`R1`–`R9`) govern behavior; Planning Contract (`KTD1`–`KTD6`) governs mechanism; Implementation Units (`U1`–`U5`) execute both.
- **Execution profile:** Single PR, 5 units (`U1`, then `U2`, `U3`, `U4`, and `U5`).
- **Stop conditions:** Stop if any existing `syncrunner`, `domain`, or `triage` integration test reveals an unrecorded SQLite `CHECK`/FK constraint violation or alters `raw_emails` cursor columns (`sender_id`, `internal_date_ms`, `gmail_message_id`) for screened-out emails.

---

## Product Contract

### Summary

Consolidate the Email admission lifecycle into one deep domain module in `internal/domain/email_admission.go`, unifying pre-LLM screening, post-LLM admission, triage and ignored-email promotion, skipped-payment recovery, and transfer-evidence transitions. Enforce 3-character trimmed uppercase currency validation and best-effort provisional-account fallback uniformly across all paths, and document the **Email admission** concept in `CONCEPTS.md`.

### Problem Frame

The rules that decide whether an email becomes a transaction, a skipped `ghost` draft, an `ignored` item, or a billing statement are currently spread across six files in two packages (`internal/syncrunner/runner.go`, `internal/syncrunner/statement_filter.go`, `internal/domain/triage.go`, `internal/domain/extraction.go`, `internal/domain/payment_email_recovery.go`, and `internal/domain/transfers.go`). Because those call sites evolved independently, they have already diverged: `runner.go` checks `Currency != ""` while `validTriageDraftSQL` requires a 3-character trimmed currency; `runner.go` swallows provisional-account creation errors while `triage.go` rolls back; `triage.go` uses a 16-parameter `admitPromotedTransactionInTx` helper; and `'rule:billing_statement'` / `'user:statement'` exclusion strings are repeated inconsistently. Testing sync admission rules today requires spinning up sync workers instead of exercising a domain interface directly.

### Key Decisions

- **Swallow provisional-account creation errors everywhere** `(session-settled: user-directed — chosen over failing and rolling back like triage.go: transactions must still land unassigned rather than failing admission or promotion when provisional account creation fails)`. Governs `R3`.
- **Enforce 3-character trimmed uppercase currency everywhere for draft validity** `(session-settled: user-approved — chosen over keeping runner.go's non-empty currency check: ghost rows written during sync must always satisfy Skipped Transactions queries)`. Governs `R2`.
- **Document "Email admission" in `CONCEPTS.md`** `(session-settled: user-approved — chosen over creating a separate GLOSSARY.md or skipping: matches the repo's existing shared vocabulary file)`. Governs `R9`.

### Requirements

**Pre-LLM screening and cursor safety**

- R1. Deterministic billing-statement screening (universal plus country-pack phrases) runs before `policy:ignore` lookup and skips LLM extraction while preserving `raw_emails` rows (`sender_id`, `internal_date_ms`, `gmail_message_id`) so Gmail sender cursors stay intact.
- R2. Draft validity requires `amount_minor > 0` and a 3-character trimmed currency normalized to uppercase across sync admission, ghost creation, ghost promotion, and ignored-email promotion.

**Admission, promotion, and resilience**

- R3. When account matching yields no account, provisional account creation is best-effort: failures are rolled back to a savepoint and swallowed so the transaction is saved unassigned (`account_id = NULL`) and no orphan provisional account remains.
- R4. Post-LLM admission re-checks live `sender_triage_policies` inside the write transaction, resolves categories against the database, normalizes `occurred_at_utc` with `received_at_utc` fallback, and returns any newly created provisional account summary so `syncrunner` can update `sync_runs` and subsequent LLM prompts post-commit.
- R5. Triage ghost promotion and no-LLM ignored-email promotion re-validate the stored draft inside the write transaction, update `triage_state = 'promoted'` without altering `email_kind` (preserving `UndoTriageVerdict` symmetry), and return created provisional account IDs for undo payloads.
- R6. Ignored-email LLM promotion validates the extracted draft before opening the write transaction (returning `UnprocessableError` on invalid draft), bypasses `sender_triage_policies`, and admits even when the model classifies the email as `non_transaction`.

**Statement exclusion, transfers, and recovery**

- R7. Statement exclusion markers (`rule:billing_statement`, `user:statement`) are owned in one place and consistently excluded from ghost triage, skipped-payment recovery, and transfer evidence; marking a statement is idempotent even when an `email_extractions` row was initially absent.
- R8. Skipped-payment email recovery preserves the predicate split between `ListSkippedPaymentEmails` (draftless skipped emails only) and `GetSkippedPaymentEmailBody` (both ghost and draftless skipped emails).

**Domain vocabulary**

- R9. `CONCEPTS.md` defines **Email admission** in the project's concise glossary style.

### Scope Boundaries

- **In scope:** `internal/domain/email_admission.go`, `internal/domain/email_admission_test.go`, `internal/domain/triage.go`, `internal/domain/triage_test.go`, `internal/domain/transfers.go`, `internal/domain/transfers_test.go`, `internal/domain/transactions.go`, `internal/syncrunner/runner.go`, `internal/syncrunner/runner_test.go`, deletion of `internal/syncrunner/statement_filter.go` and `internal/domain/payment_email_recovery.go`, and `CONCEPTS.md`.
- **Non-goals (considered and not built):**
  - Pluggable `ScreeningRule`, `TriagePolicyReader`, `TemplateClassifier`, and `TransactionComposer` interfaces — only one real production adapter exists for each; revisit if a third screening rule or replay mode is added.
  - Database schema migrations or changes to `raw_emails` / `email_extractions` columns — existing schema already supports all lifecycle states.
  - UI or HTTP route contract changes — `app/api/triage/**` responses remain unchanged.
- **Deferred to Follow-Up Work:**
  - Consolidating LLM runtime setup and prompt context across `app/api/settings/route.go`, `internal/domain/enrichment.go`, `internal/domain/triage.go`, `internal/domain/extraction.go`, and `internal/syncrunner/runner.go`.
  - Unifying single-account and batch account balance projection in `internal/domain/accounts_balance.go`.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Design C focused per-workflow functions with opaque `ScreenedEmail` token** `(session-settled: user-directed — chosen over Design A's single action-dispatched AdmitEmailInTx and Design B's configurable EmailAdmitter with 4 plugin interfaces: compile-time ordering safety, no SQLite write lock on LLM-needed emails, and no speculative single-adapter interfaces)`.
- KTD2. **Pre-LLM screening and post-LLM admission both live in `internal/domain`** `(session-settled: user-approved — chosen over leaving pre-LLM screening in syncrunner: concentrates all email-lifecycle invariants and statement filters in one package)`.
- KTD3. **`sync_runs` counter updates stay in `internal/syncrunner`** `(session-settled: user-approved — chosen over passing syncRunID into internal/domain: keeps sync bookkeeping out of domain logic while preserving single-transaction atomicity via ScreenPendingEmail's onSkipped(tx) hook and AdmitLLMExtraction's caller-owned tx)`.
- KTD4. **SQLite `SAVEPOINT` + `RELEASE SAVEPOINT` around provisional account creation:** `CreateProvisionalAccountForExtractionInTx` inserts into `accounts` before calling `replaceAccountIdentifiers`. Wrapping provisional creation in a savepoint (executing `ROLLBACK TO SAVEPOINT` followed by `RELEASE SAVEPOINT` on error) prevents orphaned provisional accounts when errors are swallowed (`R3`), while propagating context cancellation or savepoint errors to roll back the outer `RunImmediateTx`.
- KTD5. **In-transaction re-checks for `ScreenPendingEmail` and `PromoteStoredDraft`:** Inside `db.RunImmediateTx`, `ScreenPendingEmail` re-verifies `policy:ignore` (returning `NeedsLLM: true` without invoking `onSkipped` if the policy was deleted or flipped concurrently), and `PromoteStoredDraft` re-validates non-nil `AmountMinor`/`Currency` and checks `RowsAffected == 0` on the `email_extractions` update (returning `ConflictError`).
- KTD6. **Live category resolution via `ResolveKnownCategory(tx, ...)`:** Replaces `runner.go`'s worker-level `categoryLookup` snapshot map, eliminating stale-cache drift and caller boilerplate with negligible cost on a small `categories` table.

### High-Level Technical Design

```mermaid
flowchart TB
  Raw[raw_emails: pending] --> Screen[ScreenPendingEmail]
  Screen -->|billing statement| Stmt[non_transaction / rule:billing_statement]
  Screen -->|policy:ignore| IgnPre[non_transaction / policy:ignore / ignored]
  Screen -->|NeedsLLM: ScreenedEmail| LLM[LLM ExtractTransaction outside tx]
  LLM --> Admit[AdmitLLMExtraction in tx]
  Admit -->|admitted| Tx[extracted + transaction_sources]
  Admit -->|live policy:ignore| IgnPost[non_transaction / ignored]
  Admit -->|non_transaction + valid draft| Ghost[non_transaction / ghost]
  Admit -->|non_transaction, no valid draft| Plain[non_transaction / NULL]
  Ghost --> PromStored[PromoteStoredDraft in tx]
  IgnPost --> PromStored
  IgnPre --> PromLLM[PromoteExtractedEmail in tx]
  PromStored --> Tx
  PromLLM --> Tx
  Plain --> Transfer[MarkEmailAdmittedToTransfer in tx]
  Tx --> UserStmt[MarkEmailAsStatement in tx]
```

Directional pseudo-code sketch (directional guidance, not implementation specification):

```text
ScreenPendingEmail(gdb, email, countryCode, onSkipped(tx)) -> (ScreeningResult{NeedsLLM, Outcome, Screened}, err)
ScreenedEmail.ExtractionInput(gdb, basePrompt) -> llm.ExtractInput
AdmitLLMExtraction(tx, screened, extracted, extractionModel) -> (AdmissionResult{Outcome, TransactionID, CreatedProvisional}, err)
PromoteStoredDraft(tx, draft, nowUtc) -> (AdmissionResult, err)
PromoteExtractedEmail(tx, email, extracted, extractionModel, nowUtc) -> (AdmissionResult, err)
LoadEmailAdmissionStates(gdb, emailIDs) -> ([]EmailAdmissionState, err)
MarkEmailAdmittedToTransfer(tx, emailID) -> err
MarkEmailAsStatement(tx, emailID) -> err
IsValidAdmissionDraft(amountMinor, currency) -> bool
IsStatementExtractionModel(model) -> bool
IsBillingStatementEmail(subject, cleanedText, countryCode) -> bool
```

### System-Wide Impact

- **Multi-process SQLite locking (`goRoutes`):** Next.js `experimental: { goRoutes: true }` runs each API route in its own Go process sharing SQLite (`WAL`, `foreign_keys=ON`, `busy_timeout=5000`, `SetMaxOpenConns(1)`). Every multi-step admission, promotion, and transfer-evidence write must execute inside `db.RunImmediateTx` (`BEGIN IMMEDIATE`), and any swallowed provisional-account error must not swallow a canceled context or failed savepoint cleanup (see `docs/solutions/database-issues/sqlite-immediate-backfill-request-cancellation.md` and `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md`).
- **Gmail sender cursors:** `updateSenderSyncState` computes high-water marks from `raw_emails.internal_date_ms`, so screened-out emails must keep their `raw_emails` rows untouched aside from `status` and `error_message` (see `docs/solutions/logic-errors/gmail-sync-sender-cursor-and-timestamp-null.md`).
- **Billing-statement reconciliation protection:** Deterministic pre-LLM billing-statement filtering must continue to run before LLM extraction so small local models cannot misclassify statements as future-dated card charges (see `docs/solutions/logic-errors/billing-statement-future-date-reconciliation-inflation.md`).

### Risks & Dependencies

- **Savepoint stack hygiene in sibling loops:** `ApplyTriageVerdict` calls `PromoteStoredDraft` in a loop inside one `RunImmediateTx`. Failing to execute `RELEASE SAVEPOINT` after `ROLLBACK TO SAVEPOINT` leaks savepoints on SQLite's stack; `KTD4` requires releasing on both success and rollback paths.
- **Post-commit prompt mutation in `syncrunner`:** Appending `AdmissionResult.CreatedProvisional` to `prompt.Accounts` must happen strictly after `db.RunImmediateTx` commits so rolled-back account IDs never leak into subsequent LLM prompts.
- **Go test and vet under `goRoutes`:** Bare `go test ./...` and `go vet ./...` fail on `[id]` bracket directories under `app/api/`; verification must use the scoped commands in the Verification Contract (see `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md`).

---

## Implementation Units

### U1. Create Email admission module and fold billing statement filter and payment recovery

- **Goal:** Implement the deepened Email admission module in `internal/domain/email_admission.go`, absorb `statement_filter.go` and `payment_email_recovery.go`, and add direct domain tests in `internal/domain/email_admission_test.go`.
- **Requirements:** `R1`, `R2`, `R3`, `R4`, `R5`, `R6`, `R7`, `R8`
- **Dependencies:** None
- **Files:**
  - Create: `internal/domain/email_admission.go`, `internal/domain/email_admission_test.go`
  - Delete: `internal/syncrunner/statement_filter.go`, `internal/domain/payment_email_recovery.go`
- **Approach:**
  1. Move `IsBillingStatementEmail` and its phrase tables from `internal/syncrunner/statement_filter.go` into `internal/domain/email_admission.go` (`KTD2`).
  2. Define canonical statement model constants (`rule:billing_statement`, `user:statement`, `policy:ignore`), `IsStatementExtractionModel`, `IsValidAdmissionDraft` (`amountMinor > 0 && len(strings.TrimSpace(currency)) == 3`), shared `resolveAdmissionOccurredAt(candidateUtc, receivedAtUtc)`, and shared SQL statement exclusion predicates.
  3. Implement `ScreenPendingEmail` (`KTD1`, `KTD3`, `KTD5`), `ScreenedEmail.ExtractionInput`, `AdmitLLMExtraction` (`KTD1`, `KTD4`, `KTD6`), `PromoteStoredDraft` (`KTD4`, `KTD5`), `PromoteExtractedEmail` (`KTD4`), `LoadEmailAdmissionStates` (deduplicating input IDs), `MarkEmailAdmittedToTransfer`, and `MarkEmailAsStatement` (inserting a minimal `user:statement` `email_extractions` row if `UPDATE` affects 0 rows).
  4. Fold `ListSkippedPaymentEmails` and `GetSkippedPaymentEmailBody` from `internal/domain/payment_email_recovery.go` into `internal/domain/email_admission.go` (or `triage.go`) while preserving the predicate split (`R8`).
- **Patterns to follow:** `internal/domain/triage.go` error types (`ValidationError`, `ConflictError`, `UnprocessableError`, `NotFoundError`), `db.RunImmediateTx`, `db.ReplaceEmailExtraction`, `ResolveKnownCategory`, `ResolveEffectiveEmailRole`.
- **Test scenarios:** (Domain seam catches all SQLite state transitions, savepoints, and validation rules directly without sync workers; misses worker goroutine/channel orchestration covered in `U2`.)
  - `IsBillingStatementEmail` detects universal and `ID` country-pack statements without false positives on regular receipts.
  - `ScreenPendingEmail` short-circuits billing statements before `policy:ignore`, persists `rule:billing_statement`, preserves `raw_emails` cursor columns, and runs `onSkipped(tx)` atomically.
  - `ScreenPendingEmail` skips `policy:ignore` matches, and if the policy is deleted or flipped to `admit` before `RunImmediateTx` acquires the lock, returns `NeedsLLM: true` without writing or calling `onSkipped`.
  - `AdmitLLMExtraction` admits valid transactions with uppercase-trimmed currency, creates `ghost` rows only when `IsValidAdmissionDraft` passes, leaves `triage_state = NULL` for invalid/malformed currencies, respects live `admit` and `ignore` policies, and falls back to `received_at_utc` when `occurred_at_utc` is invalid.
  - Provisional account creation failure inside `AdmitLLMExtraction` and `PromoteStoredDraft` rolls back to the savepoint, releases it, leaves zero orphan `accounts` rows, saves the transaction unassigned, and returns `CreatedProvisional == nil`.
  - `PromoteStoredDraft` rejects nil/invalid drafts and missing `email_extractions` rows with `ConflictError`, and preserves `email_kind` while setting `triage_state = 'promoted'`.
  - `PromoteExtractedEmail` rejects invalid drafts with `UnprocessableError`, bypasses `sender_triage_policies`, and admits `non_transaction` LLM classifications.
  - `MarkEmailAsStatement` is idempotent even when `email_extractions` had no prior row; `LoadEmailAdmissionStates` deduplicates IDs; `ListSkippedPaymentEmails` excludes ghost drafts while `GetSkippedPaymentEmailBody` serves both ghost and draftless skipped emails.
- **Verification:** All new tests in `internal/domain/email_admission_test.go` pass against in-memory SQLite.

### U2. Rewire syncrunner extraction worker and trim redundant admission tests

- **Goal:** Replace inline screening, admission SQL, `lookupTriagePolicyAction`, and `categoryLookup` in `internal/syncrunner/runner.go` with `domain.ScreenPendingEmail` and `domain.AdmitLLMExtraction`.
- **Requirements:** `R1`, `R2`, `R3`, `R4`
- **Dependencies:** `U1`
- **Files:**
  - Modify: `internal/syncrunner/runner.go`, `internal/syncrunner/runner_test.go`
- **Approach:**
  1. Scan `nextPendingEmail` into `domain.AdmissionEmail` and call `domain.ScreenPendingEmail` with an `onSkipped` callback that increments `sync_runs.skipped_count` (`KTD3`).
  2. Build LLM input via `screened.Screened.ExtractionInput(gdb, prompt)` and invoke `llmClient.ExtractTransaction` outside any SQLite transaction.
  3. Open `db.RunImmediateTx`, call `domain.AdmitLLMExtraction`, and update `sync_runs` (`skipped_count` or `imported_count` + `provisional_accounts_created`) in the same transaction (`KTD3`).
  4. Append `admission.CreatedProvisional` to `prompt.Accounts` strictly after `db.RunImmediateTx` commits.
  5. Remove `lookupTriagePolicyAction` and worker-level `categoryLookup`; remove the relocated `TestIsBillingStatementEmail_DetectsStatementsWithoutFalsePositives` from `runner_test.go` while keeping worker orchestration, `sync_runs` counter, and provisional-account prompt-propagation tests.
- **Patterns to follow:** Existing `db.RunImmediateTx` and `markEmailFailed` error routing in `internal/syncrunner/runner.go`.
- **Test scenarios:** (Syncrunner seam catches fetch/extract worker coordination, `sync_runs` counters, and prompt propagation; granular admission edge cases live in `U1`.)
  - Extraction worker skips billing statements without calling LLM and increments `sync_runs.skipped_count`.
  - Full sync pipelines provisional account creation on email #1 into email #2's LLM prompt after commit.
  - Extraction worker handles learned `policy:ignore`, forced `admit` (valid and invalid draft), `ghost` creation, and mid-flight policy races with accurate `sync_runs` counters.
  - Custom database categories are resolved on saved transactions without worker-level `categoryLookup` caching.
- **Verification:** `internal/syncrunner` test suite passes with zero references to `statement_filter.go` or `lookupTriagePolicyAction`.

### U3. Rewire triage promotion, ignored-email recovery, and ghost queries

- **Goal:** Delete `admitPromotedTransactionInTx` and route `ApplyTriageVerdict`, `PromoteIgnoredEmail`, and ghost-row eligibility through the Email admission module.
- **Requirements:** `R2`, `R3`, `R5`, `R6`, `R7`
- **Dependencies:** `U1`
- **Files:**
  - Modify: `internal/domain/triage.go`, `internal/domain/triage_test.go`, `internal/domain/transactions.go`
- **Approach:**
  1. Delete the 16-parameter `admitPromotedTransactionInTx` helper in `internal/domain/triage.go`.
  2. Wire `ApplyTriageVerdict` ghost promotion to `PromoteStoredDraft`, recording `res.CreatedProvisional.ID` in `UndoPayload.CreatedProvisionalAccountIDs` when non-nil (`R5`).
  3. Wire `PromoteIgnoredEmail` to `PromoteStoredDraft` (no-LLM path) and `PromoteExtractedEmail` (LLM path, validating `IsValidAdmissionDraft` before `RunImmediateTx` to preserve HTTP 422 `UnprocessableError` mapping per `R6`).
  4. Update `eligibleGhostBase` and `ApplyTriageVerdict` to use the shared statement exclusion predicate covering both `rule:billing_statement` and `user:statement` (`R7`), keeping `internal/domain/transactions.go`'s `TotalGhostCount` query aligned.
- **Patterns to follow:** `ApplyTriageVerdict` and `UndoTriageVerdict` transactional structure in `internal/domain/triage.go`.
- **Test scenarios:** (Triage seam catches verdict/undo symmetry, sibling batching, and HTTP error-type contracts.)
  - Ghost promotion via `ApplyTriageVerdict` followed by `UndoTriageVerdict` restores `ghost` state and cleans up created provisional accounts.
  - Provisional-account creation error during `ApplyTriageVerdict` still admits the transaction unassigned, leaves no orphan account, and omits any failed account ID from `UndoPayload`.
  - `PromoteIgnoredEmail` (no-LLM path) returns `ConflictError` if the stored draft becomes invalid before the write lock is acquired.
  - `PromoteIgnoredEmail` (LLM path) returns `UnprocessableError` on invalid draft and admits valid drafts even when the LLM returns `non_transaction`.
  - Emails marked `user:statement` are excluded from `ListSkippedTransactions` and `TotalGhostCount`.
- **Verification:** All tests in `internal/domain/triage_test.go` and `internal/syncrunner/triage_integration_test.go` pass.

### U4. Rewire transfer evidence checks and statement marking

- **Goal:** Replace duplicated email-status queries and inline `raw_emails`/`email_extractions` mutations in `internal/domain/transfers.go` with Email admission helpers.
- **Requirements:** `R7`
- **Dependencies:** `U1`
- **Files:**
  - Modify: `internal/domain/transfers.go`, `internal/domain/transfers_test.go`
- **Approach:**
  1. Update `loadTransferEmails` to use `LoadEmailAdmissionStates` and remove the local `userStatementExtraction` constant.
  2. Update `validateTransferEvidence` and `markStatement` to use `IsStatementExtractionModel`.
  3. Replace inline `raw_emails` and `email_extractions` updates in `attachTransferEmails` and `markStatement` with `MarkEmailAdmittedToTransfer` and `MarkEmailAsStatement`.
- **Patterns to follow:** Existing `db.RunImmediateTx` transfer transaction handling in `internal/domain/transfers.go`.
- **Test scenarios:** (Transfers seam catches statement rejection, transfer-source linkage, and statement-marking idempotency.)
  - Attaching a skipped email to a transfer marks `raw_emails.status = 'extracted'` and clears `email_extractions.triage_state`.
  - Both `rule:billing_statement` and `user:statement` emails are rejected as transfer evidence.
  - Marking an email-backed expense as a statement succeeds and is idempotent on retry, including when no prior `email_extractions` row existed.
- **Verification:** All tests in `internal/domain/transfers_test.go` pass.

### U5. Document Email admission in CONCEPTS.md

- **Goal:** Add a concise **Email admission** glossary entry to `CONCEPTS.md`.
- **Requirements:** `R9`
- **Dependencies:** `U1`
- **Files:**
  - Modify: `CONCEPTS.md`
- **Approach:** Add `## Email admission` describing the domain lifecycle (pre-LLM screening for billing statements and ignored templates, post-LLM admission into transactions or skipped drafts, and promotion/statement transitions) in 2–3 sentences matching existing `CONCEPTS.md` entries, with no file paths or function signatures.
- **Test scenarios:** Test expectation: none -- documentation-only glossary update.
- **Verification:** `CONCEPTS.md` defines **Email admission** in the same style as `Tag`, `Magic enrichment`, and `Combine`.

---

## Verification Contract

| Gate | Command | What it proves |
|---|---|---|
| Go unit & integration tests | `go test -count=1 ./internal/... ./cmd/...` | All `domain`, `syncrunner`, `db`, and `llm` tests pass with no test caching |
| Go route vetting | `while IFS= read -r f; do go vet "$f" || exit 1; done < <(find app/api -name 'route.go' | sort)` | All Next.js `goRoutes` handlers compile and vet cleanly without bracket-dir errors |
| Full app build | `bun run build` | End-to-end Next.js + `goRoutes` compilation succeeds |

---

## Definition of Done

- All 5 implementation units (`U1`–`U5`) are complete and committed cleanly.
- `internal/syncrunner/statement_filter.go`, `internal/domain/payment_email_recovery.go`, `admitPromotedTransactionInTx`, and `lookupTriagePolicyAction` are deleted with no remaining references.
- All three verification gates in the Verification Contract pass.
- No abandoned-attempt or temporary code remains in the diff.
