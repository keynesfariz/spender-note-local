---
title: Aggregate historical dashboard months before loading transaction details
date: 2026-12-10
category: database-issues
module: Monthly Spending Summary
problem_type: best_practice
component: database
applies_when:
  - "A spending summary loads individual rows for both a detailed month and a historical trend"
  - "Replacing Go integer accumulation with SQLite SUM"
tags: [sqlite, dashboard, monthly-summary, aggregation, timezone, integer-overflow]
---

# Aggregate historical dashboard months before loading transaction details

## Context

The monthly dashboard read originally loaded detailed transaction rows for all six months. The selected month needs individual rows for daily totals, category, account, and tag breakdowns, and card payments. The five earlier months only contribute reporting-currency expense and income totals. On the 50,000-transaction fixture, the original query returned 12,017 rows. A narrower projection still returned 11,507 rows, saved 1.20 ms within baseline variation, and slowed the category and tag cases. [Benchmark report](../../optimize/monthly-dashboard-summary-report.md)

## Guidance

- **Aggregate historical rows at their display granularity.** For the unfiltered summary, group expenses and income by historical month and kind. Use the UTC boundaries computed by `buildSpendingWindow` from the configured timezone, with an inclusive start and exclusive end. Combine the aggregates with detailed selected-month rows in one SQL statement so both use the same read snapshot. Only selected-month rows contribute to daily totals, breakdowns, foreign counts, and card payments. [Implementation](../../../internal/domain/transactions.go)
- **Preserve integer behavior when moving sums into SQL.** SQLite can reject an overflowing integer `SUM`. The summary retries the original row-based calculation on that error to preserve Go's existing integer behavior. Compare complete responses across timezone boundaries and include an overflow case when verifying this change. [Implementation](../../../internal/domain/transactions.go) · [Response verification](../../optimize/monthly-dashboard-summary-report.md#verification)
- **Measure filtered requests separately.** Category and tag filters can already narrow the read through indexes. The grouped query applies to unfiltered requests and preserves the existing filtered path. The retained query reduced the unfiltered median by 34.9% in June and 35.3% on a separate October workload on the same fixture. [Benchmark report](../../optimize/monthly-dashboard-summary-report.md) · [SQLite query-plan guide](sqlite-covering-indexes-and-query-plan-guards.md)
