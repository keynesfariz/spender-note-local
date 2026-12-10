---
title: Covering indexes and query-plan guards for hot SQLite read paths
date: 2026-12-10
category: database-issues
module: SQLite Query Performance
problem_type: best_practice
component: database
severity: high
applies_when:
  - "A Go/GORM SQLite read path (LIMIT page, range aggregation, balance projection) is slow or temp-sorts at production scale"
  - "Adding or changing a covering index in a golang-migrate migration"
  - "Writing an EXPLAIN QUERY PLAN regression guard for SQL queries"
tags: [sqlite, covering-index, explain-query-plan, cross-join, golang-migrate, go, benchmark, glebarez]
retire_when: "The glebarez/go-sqlite driver is upgraded to a bundled SQLite that accepts CREATE INDEX ... INCLUDE; check the driver release notes and re-probe with sqlite_version() plus a scratch CREATE INDEX ... INCLUDE before removing the trailing-key-column guidance."
---

# Covering indexes and query-plan guards for hot SQLite read paths

## Context

The ledger, dashboard, assistant, and triage read paths were fast only because the local database was still small. A deterministic 50,000-transaction fixture (`seedScaledSQLiteDB` in `internal/domain/sql_bench_fixture_test.go`) exposed the real shape: the planner looped over categories, searched transactions per category, then temp-sorted all matches for a 25-row page; balance projection streamed every movement row into Go; triage matching ran per-row lookups. The campaign (migration `000004_optimize_read_indexes`, principal query rewrites in `internal/domain/transactions.go` and `internal/domain/accounts_balance.go`, plus assistant tag-usage and triage matching changes; committed locally on `optimize/sql-hot-paths`, not yet merged as of this writing) cut total hot-path latency from ~560ms to ~220ms and p95 from 126ms to 40ms on that fixture. Three facts learned along the way are not recoverable from the final code:

1. **The bundled SQLite rejects `INCLUDE`.** `glebarez/go-sqlite` (see `go.mod`) bundles SQLite 3.41.2 in this build, and `CREATE INDEX ... INCLUDE (...)` fails with `near "INCLUDE": syntax error` even though upstream SQLite supports it since 3.31. Covering indexes here must append the included columns as trailing *key* columns (see `idx_transactions_page_order` in `internal/db/migrations/000004_optimize_read_indexes.up.sql`). Trailing key columns after the ordering prefix do not disturb prefix/range/order semantics. `VALUES` column lists in `FROM` fail the same way; use numbered `?N` placeholders instead (verified working through GORM `Raw` in `movementAggregateQuery`).
2. **SQLite will reorder joins away from your intended driving table.** In `fetchTransactionPageRows`, the planner chose (observed in this campaign's pre-change EXPLAIN run) `SCAN categories` -> `SEARCH transactions USING INDEX ... (category_id=?)` -> `USE TEMP B-TREE FOR ORDER BY`, defeating an exact page-order index. `CROSS JOIN` is SQLite's join-order fence: `FROM transactions t CROSS JOIN categories c ON ...` forces `t` first, after which the planner scans the page-order covering index in order and stops at `LIMIT`. Use it deliberately on LIMIT-ordered page queries; it changes plans, not results.
3. **A hand-copied EXPLAIN guard drifts on arrival.** In this campaign's first draft of `TestSQLExplainQueryPlans` (`internal/domain/sql_explain_test.go`), SQL strings were copied by hand and review found the balance case still explained the pre-change `IN (...)` movements query while production ran a per-account aggregation — the guard could not catch the regression it existed for. The fix that stuck: extract the production query into a builder (`movementAggregateQuery` / `movementAggregateArgs` in `internal/domain/accounts_balance.go`) and have the explain case call the same builder. Where a production query has no builder, a verbatim copy plus a comment naming the owning function is the minimum, and expect to re-verify it whenever that function changes.

## Guidance

- **Measure at scale before optimizing.** Seed a deterministic fixture (fixed PRNG seed, production-shaped distributions, `ANALYZE` after seeding) and record per-query timings from the real domain functions. At the then-current small scale every plan completes in sub-millisecond time and tells you nothing.
- **Read `EXPLAIN QUERY PLAN` before and after.** Fail the guard on unindexed `SCAN`s of large tables and on `USE TEMP B-TREE FOR ORDER BY` where an index order exists. Allowlist only documented unavoidable cases (substring `LOWER(remark) LIKE '%...%'` without FTS5; aggregate `ORDER BY` on computed totals; `COALESCE` ordering across a join). `SCAN ... USING COVERING INDEX` in the right order is a pass, not a scan violation.
- **Design covering indexes for the query's access path, then drop superseded prefixes.** A covering index whose key starts with the filter/order columns and trails the selected columns serves page, count, range-aggregation, and search queries index-only. When a new covering index makes an older index a pure prefix of itself (same leading columns, same partial predicate), drop the older one in the same migration and recreate it in the down migration — otherwise every write maintains both.
- **Push aggregation into SQL when Go only folds rows.** Streaming 50k movement rows into Go to sum them per account cost more than the grouped query; but join parameter rows (anchor mode/time, cycle bounds) as scalar parameters per account, or numbered `?N` placeholders bound once — a `VALUES`/UNION parameter join the planner scans per movement row is *slower* than the Go loop (measured on this fixture during the campaign: ~130ms for the parameter-join variant vs 41ms streaming). Verify the plan shows `SEARCH ... USING COVERING INDEX` per branch.
- **Beware fixture/production planner divergence.** The fixture runs `ANALYZE`, so `sqlite_stat1` exists there; an upgraded production file gains new indexes via migration with no stats. Equality/range paths (`account_id = ?`) picked the right indexes in probes with and without stats, but marginal choices (page-order scan vs category search) can differ. Treat guard greens as evidence about this planner+stats combination, not proof for every upgraded file.

## Why This Matters

Without the fixture and guard, each optimization is guesswork: indexes conflict, temp sorts return silently, and a "guard" that explains copied SQL reports green while production regresses to full scans on the financial hot path. The failures here were silent — no test failed when the guard case went stale, and no error appeared when `INCLUDE` was rejected until the migration ran. Encoding the plan assertions against the production builders is what makes the benchmark a regression guard instead of a one-off measurement.

## When to Apply

- Adding or changing any index in `internal/db/migrations/` for read performance.
- Rewriting a hot query's join order, filters, or aggregation shape.
- Debugging `USE TEMP B-TREE` or category-loop plans on SQLite.
- Upgrading the SQLite driver (re-probe `INCLUDE` and `VALUES` support first — see `retire_when`).

## Examples

Covering index with trailing key columns (no `INCLUDE`):

```sql
CREATE INDEX idx_transactions_page_order
  ON transactions(occurred_at_utc DESC, created_at_utc DESC, id DESC,
           source_type, account_id, amount_minor, currency, category_id, remark,
           remark_user_edited, manual_override, reviewed, note, updated_at_utc,
           kind, destination_account_id, destination_amount_minor,
           destination_currency, source_posted_at_utc, destination_posted_at_utc,
           ambiguous_source_amount);
```

Join-order fence on the page query (results unchanged, plan changed):

```sql
-- before: SCAN c; SEARCH t USING INDEX idx_transactions_category_occurred; USE TEMP B-TREE FOR ORDER BY
FROM transactions t
JOIN categories c ON c.id = t.category_id
-- after: SCAN t USING COVERING INDEX idx_transactions_page_order (stops at LIMIT)
FROM transactions t
CROSS JOIN categories c ON c.id = t.category_id
```

Guard cases must call the production builder, not a copy:

```go
// internal/domain/sql_explain_test.go
{
    name:  "account_movements_aggregate",
    query: movementAggregateQuery(),
    args:  movementAggregateArgs("acct-0", "IDR", ...),
},
```

Related: [SQLite table-rebuild migrations must serialize startup and disable foreign keys outside BEGIN IMMEDIATE](sqlite-table-rebuild-begin-immediate-goroutes.md) governs how migrations run; note its "recreate all 6 indexes" inventory is the `000002`-era set — after `000004` a `transactions` rebuild must recreate the current index set (the 6 pre-`000004` transaction indexes minus the three dropped predecessors plus the four new covering/category indexes — 7 transaction indexes in all — plus `idx_categories_name`), as asserted in `internal/db/db_test.go`.
