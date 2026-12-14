---
title: Covering indexes and query-plan guards for hot SQLite read paths
date: 2026-12-10
last_updated: 2026-12-15
category: database-issues
module: SQLite Query Performance
problem_type: best_practice
component: database
severity: high
applies_when:
  - "A Go/GORM SQLite read path (LIMIT page, range aggregation, balance projection) is slow or temp-sorts at production scale"
  - "Adding or changing a covering index in a golang-migrate migration"
  - "Writing an EXPLAIN QUERY PLAN regression guard for SQL queries"
  - "A selective tag filter is slow despite a covering-index scan"
  - "A per-account conditional aggregate over a UNION of source and destination movements dominates a balance listing"
tags: [sqlite, covering-index, explain-query-plan, cross-join, golang-migrate, go, benchmark, glebarez]
retire_when: "The glebarez/go-sqlite driver is upgraded to a bundled SQLite that accepts CREATE INDEX ... INCLUDE; check the driver release notes and re-probe with sqlite_version() plus a scratch CREATE INDEX ... INCLUDE before removing the trailing-key-column guidance."
---

# Covering indexes and query-plan guards for hot SQLite read paths

## Context

The ledger, dashboard, assistant, and triage read paths were fast only because the local database was still small. A deterministic 50,000-transaction fixture (`seedScaledSQLiteDB` in `internal/domain/sql_bench_fixture_test.go`) exposed the real shape: the planner looped over categories, searched transactions per category, then temp-sorted all matches for a 25-row page; balance projection streamed every movement row into Go; triage matching ran per-row lookups. The campaign (then migration `000004_optimize_read_indexes`, now renumbered `000005_indexes_seeds` by the baseline squash — see [sqlite-migration-squash-baseline-restamp.md](sqlite-migration-squash-baseline-restamp.md); principal query rewrites in `internal/domain/transactions.go` and `internal/domain/accounts_balance.go`, plus assistant tag-usage and triage matching changes) cut total hot-path latency from ~560ms to ~220ms and p95 from 126ms to 40ms on that fixture. Three facts learned along the way are not recoverable from the final code:

1. **The bundled SQLite rejects `INCLUDE`.** `glebarez/go-sqlite` (see `go.mod`) bundles SQLite 3.41.2 in this build, and `CREATE INDEX ... INCLUDE (...)` fails with `near "INCLUDE": syntax error` even though upstream SQLite supports it since 3.31. Covering indexes here must append the included columns as trailing *key* columns (see `idx_transactions_page_order` in `internal/db/migrations/000005_indexes_seeds.up.sql`). Trailing key columns after the ordering prefix do not disturb prefix/range/order semantics. `VALUES` column lists in `FROM` fail the same way; use numbered `?N` placeholders instead (verified working through GORM `Raw` in `movementAggregateQuery`).
2. **SQLite will reorder joins away from your intended driving table.** In `fetchTransactionPageRows`, the planner chose (observed in this campaign's pre-change EXPLAIN run) `SCAN categories` -> `SEARCH transactions USING INDEX ... (category_id=?)` -> `USE TEMP B-TREE FOR ORDER BY`, defeating an exact page-order index. `CROSS JOIN` is SQLite's join-order fence: `FROM transactions t CROSS JOIN categories c ON ...` forces `t` first, after which the planner scans the page-order covering index in order and stops at `LIMIT`. Use it deliberately on LIMIT-ordered page queries; it changes plans, not results.
3. **A hand-copied EXPLAIN guard drifts on arrival.** In this campaign's first draft of `TestSQLExplainQueryPlans` (`internal/domain/sql_explain_test.go`), SQL strings were copied by hand and review found the balance case still explained the pre-change `IN (...)` movements query while production ran a per-account aggregation — the guard could not catch the regression it existed for. The fix that stuck: extract the production query into a builder (`movementAggregateQuery` / `movementAggregateArgs` in `internal/domain/accounts_balance.go`) and have the explain case call the same builder. Where a production query has no builder, a verbatim copy plus a comment naming the owning function is the minimum, and expect to re-verify it whenever that function changes.

## Guidance

- **Measure at scale before optimizing.** Seed a deterministic fixture (fixed PRNG seed, production-shaped distributions, `ANALYZE` after seeding) and record per-query timings from the real domain functions. At the then-current small scale every plan completes in sub-millisecond time and tells you nothing.
- **Read `EXPLAIN QUERY PLAN` before and after.** Guard against unindexed scans of large tables and sorts of large result sets where an index can supply the order. For a covering-index scan, check how many rows it visits and what runs per row. For a temporary sort, check how many rows reach it and measure the full request. Record measured exceptions in the guard or the owning query's documentation.
- **Design covering indexes for the query's access path, then drop superseded prefixes.** A covering index whose key starts with the filter/order columns and trails the selected columns serves page, count, range-aggregation, and search queries index-only. When a new covering index makes an older index a pure prefix of itself (same leading columns, same partial predicate), drop the older one in the same migration — otherwise every write maintains both. This repo's baseline set is up-only (no down files to recreate dropped indexes in; see [sqlite-migration-squash-baseline-restamp.md](sqlite-migration-squash-baseline-restamp.md)), so the drop must be deliberate at authoring time.
- **Push aggregation into SQL when Go only folds rows.** Streaming 50k movement rows into Go to sum them per account cost more than the grouped query; but join parameter rows (anchor mode/time, cycle bounds) as scalar parameters per account, or numbered `?N` placeholders bound once — a `VALUES`/UNION parameter join the planner scans per movement row is *slower* than the Go loop (measured on this fixture during the campaign: ~130ms for the parameter-join variant vs 41ms streaming). Verify the plan shows `SEARCH ... USING COVERING INDEX` per branch.
- **Beware fixture/production planner divergence.** The fixture runs `ANALYZE`, so `sqlite_stat1` exists there; an upgraded production file gains new indexes via migration with no stats. Equality/range paths (`account_id = ?`) picked the right indexes in probes with and without stats, but marginal choices (page-order scan vs category search) can differ. Treat guard greens as evidence about this planner+stats combination, not proof for every upgraded file.

## Selective filters can favor different plans for count and page

The tag-filtered ledger read runs a filtered count and an ordered page query. The original predicate used a correlated `EXISTS`. The count scanned a covering transaction index and still probed tag membership for each candidate. In the measured plan, an uncorrelated `IN` in `transactionTaxonomyFilters` uses the existing `idx_transaction_tags_tag` index to start from matching tag IDs. It preserves lookup by normalized name or exact ID, with one result per matching transaction even when both lookups match. This predicate is shared with the monthly spending summary. [Transaction queries](../../../internal/domain/transactions.go) · [Tag index](../../../internal/db/migrations/000005_indexes_seeds.up.sql)

On the 50,000-transaction fixture, the filtered count went from 31.48 ms to 0.75 ms in the trace. The page query took 2.16 ms instead of 1.29 ms and sorted the matching rows. The median full read fell from 41.54 ms to 10.57 ms in three paired runs per version. For similar rewrites, time the count and page separately, compare the complete results, and vary tag frequency and page size when those workloads matter. The existing plan guard does not exercise this tag-filtered count. Review its actual plan alongside the end-to-end benchmark. [Benchmark report](../../optimize/tag-filtered-transactions-report.md) · [Query-plan guard](../../../internal/domain/sql_explain_test.go)

## Per-account aggregates: aggregate each arm in place, and drop aggregates a row cannot use

The balance projection (`projectAccountSummaries` in `internal/domain/accounts_balance.go`) originally aggregated over a `UNION ALL` derived table of source and destination movements: the derived rows carried a computed signed amount, currency, kind, and posted-at, and nine aggregates (eight conditional, plus an unconditional `COUNT(*)`) folded over them per account. On the 50,000-transaction fixture that aggregate was ~21.3ms of the ~25.7ms `ListAccounts` path (83%); the per-account latest-reconciliation lookups and account/identifier loads were negligible. Three measured changes followed:

1. **Aggregate each union arm directly.** Each arm now aggregates over `transactions` with its own signed/posted/currency expressions, and an outer select sums the nine partials. This removed the co-routine derived table and its re-scan: 25.86ms → 20.48ms median (−20.8%). When arms differ only in which columns play which role (source vs destination amounts, posted-at sources, currencies), a derived union forces one shared expression set over both; per-arm aggregation lets each arm use its own columns directly.
2. **Skip conditional aggregates the account cannot use.** Accounts without billing-cycle bounds paid for four cycle `CASE` sums guarded by `?6 = 1`; SQLite did not short-circuit those conditions enough to make them free. A lean five-aggregate variant (`movementAggregateQueryNoCycle`) for cycle-free accounts measured 20.48ms → 18.13ms (−11.5%). The lean variant currently has no EXPLAIN guard case — per the guard-drift lesson above, it needs one calling its own builder.
3. **Prefer `SUM(...) FILTER (WHERE ...)` over `SUM(CASE WHEN ... THEN ... ELSE 0 END)`** for these conditional aggregates. A probe measured 16.10ms vs 18.00ms for the two shapes over the eight-account mix, with identical results on the checked cycle and lean accounts; the experiment confirmed 18.13ms → 16.28ms (−10.2%). `SUM(...) FILTER` over an empty arm yields `NULL`, so keep the arm-level `COALESCE(..., 0)`.

Probed and rejected on the same fixture before keeping any of this: wrapping the union in a `MATERIALIZED` CTE (38.2ms vs 34.3ms base in probe), reusing a prepared statement across accounts (34.4ms, unchanged), and replacing the eight per-account queries with one grouped scan (41.5ms). The earlier `VALUES` parameter-join rejection above still stands. Per-account index `SEARCH`es stay the right shape; the wins came from what each searched row was asked to compute.

Restructuring this aggregate is exactly where the balance invariant can silently break: in every arm, the balance-affecting aggregates (`local_outflow`, `foreign_count`) must keep the `posted_at <= asOf` upper bound, and `future_transaction_count` must keep counting rows posted after now, anchored and unanchored alike ([billing-statement future-date reconciliation inflation](../logic-errors/billing-statement-future-date-reconciliation-inflation.md)). Verify a rewrite by comparing all aggregate fields against the pre-change query on the fixture (cycle and lean accounts, anchored and unanchored), not by timing alone. [Benchmark report](../../optimize/accounts-balances-report.md) · [Balance projection](../../../internal/domain/accounts_balance.go)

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

Related: [SQLite table-rebuild migrations must serialize startup and disable foreign keys outside BEGIN IMMEDIATE](sqlite-table-rebuild-begin-immediate-goroutes.md) governs how migrations run; a `transactions` rebuild under the current baseline must recreate the current index set (7 transaction indexes plus `idx_categories_name`, within the 18 `idx_%` indexes asserted by name and count in `TestOpenDatabase_FreshSchemaDefaultsAndIndexes`, `internal/db/db_test.go`), as defined in `000005_indexes_seeds.up.sql`.
