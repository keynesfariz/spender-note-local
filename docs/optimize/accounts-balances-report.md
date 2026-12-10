# Account balance listing

On the 50,000-transaction SQLite fixture, listing account summaries with balances (`ListAccounts`) fell from a **25.91ms median to 16.34ms** (−9.57ms, 36.9%). Final confirmation measured the original revision `d0427a6` and the final branch state with three paired runs each, alternating order (original samples 25.78/25.91/26.07ms; final samples 16.31/16.34/16.43ms). Each gain below cleared the spec's 5% relative threshold with a median of 3 samples. The run had no fixed latency target.

## Query changes (all in `internal/domain/accounts_balance.go`)

1. **Two-arm direct aggregation** (exp1, −20.8% standalone): each side of the movement union now aggregates in place over `transactions` with arm-specific signed/posted/currency expressions, and an outer select sums the nine partials, instead of materializing union rows into a derived table and aggregating over them. Probe forecast was ~19%; the standalone measurement (25.86ms → 20.48ms medians) supports it.
2. **Lean no-cycle aggregate** (exp2, −11.5% standalone): accounts without billing-cycle bounds use a five-aggregate variant that drops the four cycle sums. SQLite does not short-circuit the `?6 = 1` cycle conditions enough to make the wasted CASEs free (20.48ms → 18.13ms).
3. **FILTER-clause aggregates** (exp3, −10.2% standalone): conditional `SUM(CASE WHEN …)` became `SUM(…) FILTER (WHERE …)` in both builders. A probe measured 16.10ms vs 18.00ms for the two shapes with identical results on the checked accounts; the experiment confirmed the transfer (18.13ms → 16.28ms).

Attribution before experimenting put the per-account movement aggregate at ~21.3ms of the ~25.7ms full path (83%); latest-reconciliation lookups and account/identifier loading were negligible. Probed and rejected on overlay probe tests against the scaled fixture (best-of-10, eight accounts with cycle bounds forced on): a materialized CTE wrapper (38.2ms vs 34.3ms for the then-current query), prepared-statement reuse (34.4ms, unchanged), and one grouped scan over all accounts (41.5ms).

## Verification and limits

- Every harness run included the account behavior tests (anchors, foreign currency, billing cycles, future-dated exclusion, backdated reconciliation) and the EXPLAIN guard over the unchanged full-query builder; `unexpected_scans` stayed 0.
- `go test ./internal/...` passes on the final state, and the Fallow audit verdict is `pass`.
- No holdout was configured, so selection and reporting share the same synthetic fixture workload; gains may depend on the fixture's account mix (8 accounts, 3 credit cards).
- The lean no-cycle query is not referenced by the EXPLAIN guard, which still explains only the full nine-aggregate builder.
- The run stopped after 3 kept experiments because the one remaining idea (an expression index on the posted-at expression) needs a migration outside the approved mutable scope; it is recorded as deferred in the experiment log.

Local benchmark and judge cost was $0 (hard metric, no judge). Model usage cost was unavailable. The ledger is at `.context/compound-engineering/ce-optimize/accounts-balances/experiment-log.yaml`.
