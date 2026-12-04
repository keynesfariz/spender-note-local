# Backend Monolith Decomposition & Triage Vocabulary

## Problem Statement

Three core Go backend files have accumulated multiple unrelated responsibilities and 150–230 line god functions: the triage module combines skipped-draft listing, verdict/undo workflows, policy CRUD, and ignored-email recovery in a single 1,203-line file; the transactions module mixes SQL query building, 6-month trend math, and 5-dimension in-memory aggregation inside a 230-line summary function; and the sync runner embeds a 42-line stateful closure with duplicated 401 retry logic inside a 152-line fetch worker. Additionally, triage and email admission code repeats raw status/action string literals and mixes legacy `"ghost"` naming with the documented "skipped drafts" vocabulary.

## Solution

Split the monolithic Go files along clear domain boundaries, extract cohesive pure helpers for spending-cycle aggregation and Gmail fetch-and-persist retries, introduce typed Go constants for email admission and triage states/actions, and align internal naming with the project's "skipped drafts" glossary term.

## User Stories

1. As a backend engineer, I want the triage domain module split by responsibility (skipped-draft listing, verdict/undo workflows, sender policy CRUD, and ignored-email recovery), so that I can modify one workflow without navigating a 1,200-line file.
2. As a backend engineer, I want `ApplyTriageVerdict` and `UndoTriageVerdict` broken into focused helper steps (validation, SQL lookup, policy upsert, sibling promotion, undo-payload assembly), so that the transactional flow is readable top-to-bottom.
3. As a user applying or undoing a triage verdict on a skipped draft, I want sibling emails, learned sender policies, and undo state to behave identically after refactoring, so that email admission remains accurate.
4. As a backend engineer, I want typed string constants/enums for triage actions and email admission statuses (`promote`, `ignore`, `admit`, `ignored`, `promoted`, `non_transaction`, and skipped-draft status), so that typos are caught at compile time and valid states are self-documenting.
5. As a backend engineer, I want internal `"ghost"` / `OutcomeGhost` / `mapGhostRows` identifiers aligned with the `CONCEPTS.md` term "skipped draft" (while keeping any persisted database values or API wire contracts backward-compatible), so that code matches domain documentation.
6. As a backend engineer, I want the monthly spending summary's 5-dimension aggregation (daily, 6-month trend, category, account, tags) and group sorting extracted into pure helper functions separate from SQL query execution, so that net spending calculations can be read and tested in isolation.
7. As a user viewing the dashboard for a spending cycle, I want net spending totals, 6-month trends, and category/account/tag breakdowns to remain byte-for-byte identical, so that my financial reporting is unaffected.
8. As a backend engineer, I want transaction listing query construction separated from row mapping in `listTransactionsAt`, so that filter changes do not require editing a 180-line function.
9. As a backend engineer, I want the sync runner's fetch worker separated from its message persistence step and 401 token-refresh retry helper, so that concurrency state (`sync.Mutex`, error capture, fetched counters) is explicit and easy to reason about.
10. As a user syncing Gmail, I want expired OAuth tokens to refresh and retry transparently without losing fetched messages or double-counting progress, so that background sync stays reliable.

## Implementation Decisions

- **Triage module split:** Split the single triage domain file into cohesive files within the same `domain` package: skipped-draft queries, verdict/undo execution, sender policy management, and ignored-email recovery. Decompose `ApplyTriageVerdict` and `UndoTriageVerdict` into small, named helper functions called within the transaction boundary.
- **Typed constants & glossary alignment:** Define typed constants in the domain package for email admission outcomes, raw email statuses, and triage verdict actions. Rename internal Go symbols from `Ghost` to `SkippedDraft` where they are not part of the persisted SQLite schema or external JSON contract; document any legacy DB string values at the constant definition.
- **Spending summary & listing helpers:** Extract pure aggregation and sorting helpers from `GetFilteredMonthlySpendingSummary` so the exported function orchestrates input validation, SQL fetch, and pure aggregation. Similarly separate filter-clause building from row scanning in `listTransactionsAt`.
- **Sync runner fetch worker:** Extract a dedicated message-persistence helper struct/method and a reusable 401 token-refresh retry wrapper from `runFetchWorker`, eliminating the 42-line inline closure mutating outer variables.
- **Zero wire or schema regressions:** Keep all exported package signatures, SQLite schema values, and HTTP JSON payloads backward-compatible.

## Testing Decisions

- **What makes a good test:** Verify externally observable domain behavior (triage verdict + undo round-trips, spending-cycle net spending & trend totals, sync worker fetch/retry/persistence outcomes) through the existing package entrypoints rather than testing private helper wiring.
- **Modules to test:** Domain triage workflows, domain monthly spending summary and transaction listing, and syncrunner fetch/retry orchestration.
- **Prior art:** Extend and run the existing Go integration test suites (`internal/domain/triage_test.go`, `internal/domain/transactions_test.go`, `internal/domain/transactions_summary_series_test.go`, `internal/syncrunner/runner_test.go`, `internal/syncrunner/triage_integration_test.go`).

## Out of Scope

- Migrating existing SQLite database rows that store legacy `"ghost"` string values.
- Changing HTTP API response schemas or frontend TypeScript types.
- Standardizing domain error types and deduplicating email admission / LLM normalization logic (covered in the sibling backend spec).

## Further Notes

- Run `go test ./...` after each file split to guarantee zero behavioral drift while reorganizing the `domain` and `syncrunner` packages.
