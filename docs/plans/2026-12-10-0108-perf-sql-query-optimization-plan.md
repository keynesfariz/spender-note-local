---
title: SQL Query Optimization with ce-optimize - Plan
type: perf
date: 2026-12-10
topic: sql-query-optimization
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# SQL Query Optimization with ce-optimize - Plan

## Goal Capsule

- **Objective:** Keep the app's core ledger, dashboard, assistant, and triage read paths fast and free of avoidable full-table scans or N+1 query loops as transaction and email volume scales to 50k–100k rows.
- **Means:** Run a single unified `ce-optimize` campaign over a deterministic scaled SQLite benchmark suite and commit the resulting query rewrites, standard SQLite migrations/indexes, and permanent Go benchmark + `EXPLAIN QUERY PLAN` check (`KTD1`, `KTD2`).
- **Product Authority:** This Product Contract governs scope, optimization levers, and success criteria for the SQL optimization campaign; `ce-plan` owns the benchmark fixture design, `ce-optimize` spec YAML, and implementation sequencing.
- **Execution Profile:** Single PR (`execution: code`), 4 sequential implementation units (`U1`–`U4`).
- **Stop Conditions:** Stop if any optimization introduces a behavioral regression in `go test ./internal/...`, requires FTS5/denormalized tables (`R4`), or breaks SQLite's `SetMaxOpenConns(1)` WAL model (`R4`).
- **Open Blockers:** None.

---

## Product Contract

*Product Contract preservation: Product Contract unchanged.*

### Summary

Build a single unified `ce-optimize` campaign targeting all hot read paths plus triage N+1 loops against a deterministic 50k–100k transaction fixture with proportional email and triage rows. The optimization loop minimizes total and p95 suite latency using query rewrites, batching, and standard SQLite migrations/indexes, while keeping the Go benchmark and `EXPLAIN QUERY PLAN` check in the repo permanently with zero regressions on existing correctness tests.

### Problem Frame

Today's local database (`data/spender.db`) holds ~200 transactions and ~300 emails, so full-table scans, temporary B-tree sorts, and per-row N+1 lookups complete in sub-millisecond time and go unnoticed. Live `EXPLAIN QUERY PLAN` inspection already shows full scans and temporary sorts on unfiltered transaction pagination, remark search, untagged filtering, latest account reconciliations, assistant aggregations, and triage views, alongside an N+1 account-matching loop in skipped-draft triage. Because the repository has no Go SQL benchmarks or `EXPLAIN` verification harness, optimizing queries by hand risks guesswork, conflicting indexes on `transactions`, and silent regressions as the ledger grows.

### Key Decisions

- **Single unified hot-read + triage benchmark suite** — Tuning all hot read paths and triage queries in one `ce-optimize` run lets shared `transactions` and `email_extractions` indexes be evaluated together without conflicting migrations. Governs R1, R2.
- **Query rewrites, batching, and standard SQLite indexes only** — Allowing query rewrites, N+1 batching, and new `golang-migrate` migrations (including covering and expression indexes) while excluding FTS5 virtual tables and denormalized summary tables keeps the SQLite schema simple and maintainable. Governs R3, R4.
- **Keep the Go benchmark and `EXPLAIN QUERY PLAN` check permanently in the repo** — Committing the harness turns a one-off optimization into a repeatable regression guard for future schema and query changes. Governs R5, R6.
- **Minimize total/p95 suite latency without a hard millisecond ceiling** — `ce-optimize` runs until its stopping criteria or plateau rather than stopping at an arbitrary per-query budget. Governs R1, R7.

### Requirements

**Benchmark Scope & Fixture**

- R1. The `ce-optimize` target suite covers all hot read paths — transaction pagination, transaction search and filters (including category, tag/untagged, and remark search), monthly spending summaries, account balance and reconciliation queries, and assistant analytics queries — plus triage read paths with N+1 loops (including skipped-draft account matching and ignored-email sender listing).
- R2. The benchmark runs against a deterministic synthetic SQLite fixture populated with 50k–100k transactions and proportional accounts, categories, tags, raw emails, email extractions, and transaction sources.

**Allowed Optimization Levers**

- R3. Optimizations may rewrite SQL queries, batch N+1 query loops in Go, and add standard SQLite indexes (including composite, partial, covering, and expression indexes) via new embedded `golang-migrate` migrations under `internal/db/migrations/`.
- R4. Optimizations must not introduce FTS5 virtual tables, materialized or denormalized summary tables, or changes to SQLite's `SetMaxOpenConns(1)` WAL connection model.

**Permanent Verification Harness**

- R5. The Go benchmark suite and an automated `EXPLAIN QUERY PLAN` check remain committed in the repository after the `ce-optimize` run finishes.
- R6. The `EXPLAIN QUERY PLAN` check flags unintended full-table `SCAN`s on indexed paths while explicitly documenting known unavoidable exceptions (such as substring `LOWER(remark) LIKE '%...'` search without FTS5).
- R7. Every kept optimization must pass the full existing Go test suite (`go test ./...` excluding bracketed Next.js route dirs per repo convention) with zero behavioral regressions.

### Success Criteria

- Measurable reduction in total and p95 latency across the 50k–100k row hot-read + triage benchmark suite compared to the recorded baseline.
- Elimination of avoidable full-table `SCAN`s, `USE TEMP B-TREE` sorts where index order can satisfy the query, and N+1 loops across the in-scope queries.
- All existing Go correctness tests and the new `EXPLAIN QUERY PLAN` check pass cleanly on the final branch.

### Scope Boundaries

- **Deferred for later:** Syncrunner ingestion queries (`internal/syncrunner/runner.go`) and low-traffic admin/settings queries.
- **Out of scope:** FTS5 full-text search virtual tables, denormalized/materialized summary tables, and connection-pool architecture changes.

### Sources

- Prior DB performance & migration plan: `docs/plans/2026-11-23-0210-feat-db-query-performance-and-go-migrate-plan.md`
- SQLite `goRoutes` & `BEGIN IMMEDIATE` constraints: `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md`, `docs/solutions/database-issues/sqlite-savepoint-release-and-cancellation-in-immediate-tx.md`
- Database setup & migrations: `internal/db/db.go`, `internal/db/migrations/000001_baseline.up.sql`–`000003_add_assistant_tables.up.sql`
- In-scope query sites: `internal/domain/transactions.go`, `internal/domain/accounts_balance.go`, `internal/domain/assistant_tools.go`, `internal/domain/categories.go`, `internal/domain/tags.go`, `internal/domain/triage_skipped.go`, `internal/domain/triage_ignored.go`

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Deterministic 50,000-transaction synthetic fixture seeded in Go** — Seed a reproducible SQLite database once per benchmark run with 50,000 `transactions`, 8 `accounts`, 25 `categories`, 40 `tags`, ~60,000 `raw_emails` / `email_extractions` (including skipped and ignored rows), and ~50,000 `transaction_sources` / `transaction_tags` using a fixed PRNG seed. This exposes every full-table scan, temp B-tree sort, and N+1 cliff while keeping each `ce-optimize` evaluation under a few seconds. Governs R2.
- KTD2. **Permanent Go benchmark + `EXPLAIN QUERY PLAN` test in `internal/domain/`** — Exercise the real domain functions (`ListTransactions`, `GetMonthlySpendingSummary`, `ListAccounts`, `assistant_tools` queries, `triage_skipped`, `triage_ignored`) directly rather than duplicating SQL strings in a separate script, so query rewrites are automatically covered by both timing and query-plan assertions. Governs R1, R5, R6.
- KTD3. **`ce-optimize` with `type: hard` and JSON metric emitter** — Add a thin benchmark runner command (`go test -run=TestSQLBenchmarkJSON ./internal/domain` or `go test -bench=BenchmarkSQLHotPaths`) that outputs a single JSON object (`total_ms`, `p95_ms`, per-query timings, `unexpected_scans`) for `ce-optimize` to score. Keep `internal/domain/` and `internal/db/migrations/` in `scope.mutable`, and keep the fixture generator, `EXPLAIN` rules, and existing Go tests in `scope.immutable`. Governs R1, R3, R4, R7.
- KTD4. **Explicit `EXPLAIN QUERY PLAN` allowlist for unavoidable substring scans** — The `EXPLAIN` check fails on any unexpected `SCAN <table>` against large tables (`transactions`, `raw_emails`, `email_extractions`, `transaction_sources`, `transaction_tags`), with `LOWER(remark) LIKE '%...'` explicitly allowlisted per R4/R6 because FTS5 is out of scope. Governs R4, R6.
- KTD5. **Standard `golang-migrate` migrations for new indexes** — Any new composite, partial, covering, or expression indexes land in numbered embedded migrations (`internal/db/migrations/000004_*.up.sql` / `.down.sql`) and are asserted in `internal/db/db_test.go` alongside existing `sqlite_master` index checks. Governs R3, R4.

### High-Level Technical Design

Directional flow for the measurement harness and `ce-optimize` loop:

```mermaid
flowchart TB
  F[Deterministic 50k-row SQLite Fixture] --> B[Go Hot-Read & Triage Benchmark Suite]
  F --> E[EXPLAIN QUERY PLAN Checker]
  B --> M[JSON Metrics: total_ms, p95_ms, per-query]
  E --> G[Degenerate Gate: unexpected_scans == 0]
  T[Existing Go Tests: go test ./internal/...] --> G
  M --> O[ce-optimize Loop: query rewrites, batching, migrations]
  G --> O
  O -->|Keep winners| W[Final Branch + Permanent Benchmark & EXPLAIN Tests]
```

### Assumptions

- `go test ./internal/...` is the canonical Go test invocation (avoiding Next.js bracketed route directories under `app/api/`, per `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md`).
- SQLite's `SetMaxOpenConns(1)` and WAL pragmas in `internal/db/db.go` remain unchanged (`R4`).
- `ce-optimize` runs serially (`execution.mode: serial`, `execution.max_concurrent: 1`) on a local worktree branch (`optimize/sql-hot-paths`) to avoid SQLite file-lock contention during timing runs.

### Sequencing

1. **U1** — Build the deterministic 50k-row fixture, Go hot-read + triage benchmark suite, and `EXPLAIN QUERY PLAN` test in `internal/domain/`.
2. **U2** — Author the `ce-optimize` spec YAML (`type: hard`) pointing at the U1 measurement command and verifying clean-tree baseline capture.
3. **U3** — Run `ce-optimize` to iteratively apply query rewrites, batch triage N+1 loops, and add standard SQLite index migrations (`internal/db/migrations/`).
4. **U4** — Finalize migration index assertions in `internal/db/db_test.go`, remove any abandoned experiment artifacts, and run the full verification contract.

---

## Implementation Units

### U1. Deterministic 50k-Row Fixture, Benchmark Suite, and EXPLAIN Checker

- **Goal:** Establish a reproducible, permanent Go benchmark and `EXPLAIN QUERY PLAN` verification harness covering all in-scope hot read paths and triage queries at 50k-transaction scale.
- **Requirements:** R1, R2, R5, R6
- **Files:**
  - `internal/domain/sql_bench_fixture_test.go` (new)
  - `internal/domain/sql_bench_test.go` (new)
  - `internal/domain/sql_explain_test.go` (new)
- **Approach:**
  - Build a deterministic fixture helper (`seedScaledSQLiteDB`) using `internal/db.OpenDatabase` on a temp file (so embedded migrations and custom SQLite functions like `spender_normalized_sender` / `spender_unicode_lower` run identically to production) and bulk-inserting 50,000 `transactions` + proportional `accounts`, `categories`, `tags`, `raw_emails`, `email_extractions` (including `skipped` and `ignored` states), `transaction_sources`, and `transaction_tags` inside a single `BEGIN IMMEDIATE` transaction.
  - Cover all in-scope read paths in `sql_bench_test.go`: unfiltered transaction pagination, category/tag/untagged/remark-search filtered pagination, `GetMonthlySpendingSummary`, account balance + latest reconciliation queries, assistant period-comparison and top-descriptions queries, skipped-draft triage listing (exposing the N+1 `MatchAccountForExtraction` loop), and ignored-email sender listing.
  - Add a JSON-emitting test helper (`TestSQLBenchmarkJSON`, gated behind an env flag like `SPENDER_SQL_BENCH_JSON=1` so normal `go test` stays fast) that runs warm iterations and prints `{ "total_ms": ..., "p95_ms": ..., "queries": { ... } }`.
  - Add `TestSQLExplainQueryPlans` in `sql_explain_test.go` that runs `EXPLAIN QUERY PLAN` on the representative in-scope queries against the migrated schema and fails on any unexpected `SCAN` of large tables, with `LOWER(remark) LIKE '%...'` explicitly allowlisted (`KTD4`).
- **Test Scenarios:**
  - Fixture seeds cleanly with deterministic row counts and passes all `STRICT` table and foreign-key constraints.
  - `SPENDER_SQL_BENCH_JSON=1 go test -run=TestSQLBenchmarkJSON ./internal/domain` prints valid JSON with non-zero timings for every in-scope query family.
  - `go test -run=TestSQLExplainQueryPlans ./internal/domain` executes cleanly and accurately reports current baseline `SCAN` / `TEMP B-TREE` violations before optimization.
- **Verification:** `go test -v -run="TestSQLExplainQueryPlans|TestSQLBenchmarkJSON" ./internal/domain`

### U2. Author `ce-optimize` Spec YAML

- **Goal:** Define the `ce-optimize` specification (`type: hard`) that scores candidate query rewrites, batching, and index migrations against the U1 harness.
- **Requirements:** R1, R3, R4, R7
- **Files:**
  - `.context/compound-engineering/ce-optimize/sql-hot-paths/spec.yaml` (new, or resolved durable state root)
- **Approach:**
  - Configure `type: hard`, primary metric `total_ms` (lower is better) with `p95_ms` tracked in diagnostics/objectives.
  - Set degenerate gates: `go test ./internal/...` must pass (zero regressions, `R7`) and `unexpected_scans == 0` once allowlisted exceptions are respected (`R6`).
  - Set `scope.mutable` to `internal/domain/*.go` (excluding `*_test.go`) and `internal/db/migrations/*`, and `scope.immutable` to `internal/domain/sql_bench_fixture_test.go`, `internal/domain/sql_bench_test.go`, `internal/domain/sql_explain_test.go`, and existing `*_test.go` files.
  - Set conservative initial caps (`execution.mode: serial`, `execution.max_concurrent: 1`, `stopping.max_iterations: 8`, `stopping.max_hours: 1`).
- **Test Scenarios:**
  - Spec validates cleanly against `ce-optimize` schema rules and produces a verified baseline checkpoint (`CP-1`).
- **Verification:** `ce-optimize` Phase 0–1 baseline validation succeeds with clean working tree.

### U3. Run `ce-optimize` Optimization Loop

- **Goal:** Iteratively optimize the in-scope SQL queries, triage N+1 loops, and SQLite indexes, keeping only verified winners.
- **Requirements:** R1, R3, R4, R6, R7
- **Files:**
  - `internal/domain/transactions.go` (modify)
  - `internal/domain/accounts_balance.go` (modify)
  - `internal/domain/assistant_tools.go` (modify)
  - `internal/domain/triage_skipped.go` (modify)
  - `internal/domain/triage_ignored.go` (modify)
  - `internal/db/migrations/000004_optimize_read_indexes.up.sql` (new, as needed)
  - `internal/db/migrations/000004_optimize_read_indexes.down.sql` (new, as needed)
- **Approach:**
  - Let `ce-optimize` generate and test hypotheses in priority order:
    1. Eliminate the `SCAN t` + `USE TEMP B-TREE FOR ORDER BY` on `fetchTransactionPageRows` (aligning index order with `occurred_at_utc DESC, created_at_utc DESC, id DESC`).
    2. Batch `MatchAccountForExtraction` in `triage_skipped.go` to eliminate the per-row N+1 query loop.
    3. Optimize `accounts_balance.go` latest-reconciliation `ROW_NUMBER()` index alignment and `assistant_tools.go` aggregation/grouping queries.
    4. Tighten `triage_ignored.go` distinct sender listing and `transactions.go` untagged/category-name filters where measurable wins exist.
  - Reject any candidate that introduces FTS5, denormalized tables, or connection-pool changes (`R4`), or fails `go test ./internal/...` (`R7`).
- **Test Scenarios:**
  - Every kept iteration improves `total_ms` / `p95_ms` over the prior best on the 50k-row fixture.
  - `TestSQLExplainQueryPlans` passes with zero unallowlisted full-table scans on large tables.
  - All existing domain and DB tests pass without modification.
- **Verification:** `SPENDER_SQL_BENCH_JSON=1 go test -run=TestSQLBenchmarkJSON ./internal/domain` and `go test ./internal/...`

### U4. Finalize Index Assertions, Cleanup, and Full Verification

- **Goal:** Lock in new migration index assertions, remove any dead-end experiment artifacts, and verify the full repo quality gates.
- **Requirements:** R3, R5, R6, R7
- **Files:**
  - `internal/db/db_test.go` (modify — assert any new indexes added in `000004_*`)
- **Approach:**
  - Add `sqlite_master` assertions in `internal/db/db_test.go` for any new indexes introduced in U3, matching the existing pattern at `internal/db/db_test.go:49-68`.
  - Verify `000004_*.down.sql` cleanly rolls back the new indexes.
  - Confirm no temporary or abandoned experiment files remain in the git working tree.
- **Test Scenarios:**
  - Fresh DB migration up + down + up succeeds cleanly in `internal/db/db_test.go`.
  - Full Go test suite and frontend/fallow lint pass with zero errors.
- **Verification:** `go test ./internal/...` and `bun run lint`

---

## Verification Contract

| Check | Command | Applies To | Pass Signal |
|---|---|---|---|
| Full Go test suite | `go test ./internal/...` | U1, U3, U4 | Exit 0, zero failures |
| EXPLAIN QUERY PLAN guard | `go test -v -run=TestSQLExplainQueryPlans ./internal/domain` | U1, U3, U4 | Exit 0, zero unallowlisted `SCAN`s on large tables |
| 50k-row SQL benchmark | `SPENDER_SQL_BENCH_JSON=1 go test -v -run=TestSQLBenchmarkJSON ./internal/domain` | U1, U2, U3, U4 | Valid JSON; measurable reduction in `total_ms` and `p95_ms` vs baseline |
| Repo lint & Fallow audit | `bun run lint` | U4 | Exit 0, zero new `fail` findings |

---

## Definition of Done

- All four units (`U1`–`U4`) are complete and verified against the Verification Contract above.
- The deterministic 50k-row Go benchmark suite and `TestSQLExplainQueryPlans` remain committed in `internal/domain/`.
- Total and p95 latency across the hot-read + triage benchmark suite show measurable improvement over the recorded baseline, with zero regressions in `go test ./internal/...`.
- No FTS5 virtual tables, denormalized summary tables, or SQLite connection-pool changes were introduced.
- All abandoned experiment code and temporary scratch artifacts from `ce-optimize` are cleaned up before final handoff.
