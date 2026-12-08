---
title: Daily Average Spending in Current Cycle - Plan
type: feat
date: 2026-12-08
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
origin: docs/daily-average-spending-design.md
---

# Daily Average Spending in Current Cycle - Plan

## Goal Capsule

- **Objective:** Users viewing the dashboard can see their average daily spending pace across settled days in the selected Spending cycle without today's unsettled transactions distorting the figure.
- **Means:** Extend `MonthlySpendingSummary` in the Go backend to compute both Expenses/day and Net spending/day over settled days in the app's configured timezone, regenerate TypeScript types, and render a dedicated Daily Average strip directly below `MonthlySummary` (KTD1, KTD2).
- **Authority:** `Product Contract` owns user-visible behavior; `Planning Contract` owns implementation mechanisms; `Implementation Units` execute within both.
- **Execution profile:** Single PR; 3 dependency-ordered units (`U1` → `U2` → `U3`).
- **Stop conditions:** Stop and surface to the user if `cmd/gen-ts-types` cannot represent nullable `int64` fields as `number | null` without modifying the generator, or if `GetFilteredMonthlySpendingSummary` timezone resolution disagrees with `LoadTimezone`.
- **Owner:** Implementing agent (`ce-work`) completes all units and verification gates.

## Product Contract

### Summary

Add a dedicated Daily Average strip directly below `MonthlySummary` on the dashboard showing both **Expenses/day** and **Net spending/day** for the selected **Spending cycle**. Both averages are computed in the Go backend over **Settled days** (day 1 through yesterday in the app's configured timezone for the current cycle, or all days for past cycles), respect active category and tag filters, and display an explicit empty state on day 1 of the current cycle and on future cycles.

### Problem Frame

The dashboard currently shows cumulative monthly totals (`Net spending`, `Expenses`, `Income`, `Card payments`) and daily bar charts, but does not tell the user their average daily spending pace. Because today's transactions are not yet settled, dividing month-to-date spending by a count that includes today artificially depresses the daily average.

### Key Decisions

- **Both Expenses/day and Net spending/day** (session-settled: user-directed — chosen over Expenses only and Net spending only: gives a positive gross burn rate alongside the net figure matching the hero metric). Governs R1.
- **Empty state on day 1 of the current cycle** (session-settled: user-approved — chosen over previous-cycle fallback and day-1 today-only estimate: stays faithful to the settled-day rule without dividing by zero or mixing cycles). Governs R3.
- **Dedicated Daily Average strip below `MonthlySummary`** (session-settled: user-approved — chosen over inline inside `MonthlySummary` and inside `DashboardCharts`: gives both averages equal visual weight and one shared settled-day caption without cramping the 3-column totals grid). Governs R5.
- **Full-month average on past cycles, empty state on future cycles** (session-settled: user-approved — chosen over hiding on past months or same-day-of-month truncation: every day in a past cycle is already settled). Governs R4.
- **No reference line on `DashboardCharts`** (session-settled: user-approved — chosen over adding a dashed Expenses/day line: keeps the first version focused and avoids choosing one average to overlay). Governs R6.

### Requirements

**Calculation and cutoff**
- R1. Compute two daily averages for the selected **Spending cycle**: **Expenses/day** (gross expenses over settled days) and **Net spending/day** (expenses minus income over settled days), excluding transfers, card payments, and foreign-currency transactions just like `MonthlySummary`.
- R2. For the current **Spending cycle**, include only **Settled days** (day 1 through yesterday in the app's configured timezone), excluding today's transactions from both numerator and denominator and including zero-spend settled days in the denominator.
- R3. On day 1 of the current **Spending cycle** (0 settled days), return no numeric average and display an explicit empty state (`—` with a short note such as "Available tomorrow").
- R4. For past **Spending cycles**, divide by the total number of calendar days in that month; for future **Spending cycles**, return 0 settled days and display the empty state.

**Dashboard presentation and filtering**
- R5. Render both **Expenses/day** and **Net spending/day** in a dedicated Daily Average strip directly below `MonthlySummary`, alongside a shared caption showing the settled-day window and count (e.g., `Dec 1–7 · 7 settled days`).
- R6. Respect active category and tag filters from `SpendingFiltersBar` identically to `MonthlySummary`, and do not add a reference line to `DashboardCharts`.

### Scope Boundaries

- **In scope:** Backend settled-day daily average calculation in `MonthlySpendingSummary`, TypeScript type regeneration, and the new `DailyAverageStrip` dashboard component.
- **Not built (considered and excluded):**
  - Horizontal average reference line on `DashboardCharts` — excluded per user preference (R6); revisit if users want visual day-by-day comparison against pace.
  - Separate refund vs. salary classification — not supported by the current transaction kind model (`expense`/`income`/`transfer`).

## Planning Contract

### Key Technical Decisions

- KTD1. **Compute settled-day cutoff and averages in the Go backend** (session-settled: user-approved — chosen over frontend calculation from `dailySeries`: the backend already owns the app's configured timezone via `LoadTimezone` and integer minor-unit arithmetic, preventing browser-timezone drift). Governs R1, R2, R3, R4.
- KTD2. **Derive settled sums from `agg.daily` with `math.Round` to nearest minor unit and nullable pointers for 0 settled days** — `aggregateSpendingRows` already produces a complete, contiguous `[]DailySpendingPoint` slice (index `0` = day 1 through `len-1` = last day of month) in the configured timezone, already filtered by category/tag and excluding foreign-currency/transfer rows. Summing `agg.daily[:settledDays]` guarantees zero-spend days are counted and today's transactions are excluded without an extra SQL query. Returning `*int64` (`nil` when `settledDays == 0`) makes the empty state explicit in JSON (`null`) rather than overloading `0`.
- KTD3. **Inject a clock seam for deterministic Go tests** — introduce an unexported helper (or package-level `nowFunc = time.Now` / helper taking `now time.Time`) in `internal/domain/transactions.go` so unit tests can deterministically exercise day-1, mid-month, past-month, and future-month boundaries without depending on wall-clock time.

### Sources & Research

- `docs/daily-average-spending-design.md` — origin design doc capturing all settled product and placement decisions.
- `CONCEPTS.md` — canonical definitions for **Spending cycle**, **Net spending**, and **Settled day**.
- `internal/domain/transactions.go` (`MonthlySpendingSummary`, `GetFilteredMonthlySpendingSummary`, `aggregateSpendingRows`) — existing summary computation and contiguous `DailySeries` builder.
- `internal/domain/transactions_summary_series_test.go` — existing test suite for `GetFilteredMonthlySpendingSummary` and `DailySeries`.
- `components/dashboard/monthly-summary.tsx` and `components/dashboard/dashboard-view-sections.tsx` — existing dashboard layout and currency formatting (`formatMinorCurrency`).
- `package.json` — `bun run generate:types` (`go run ./cmd/gen-ts-types`) and `bun run check:types` for Go-to-TypeScript contract sync.

## Implementation Units

### U1. Compute settled-day daily averages in Go spending summary

- **Goal:** Extend `MonthlySpendingSummary` and `GetFilteredMonthlySpendingSummary` to compute `SettledDays`, `DailyAvgExpenseMinor`, and `DailyAvgNetMinor` using the app's configured timezone.
- **Requirements:** R1, R2, R3, R4, R6 (KTD1, KTD2, KTD3)
- **Dependencies:** None
- **Files:**
  - Modify: `internal/domain/transactions.go`
  - Test: `internal/domain/transactions_summary_series_test.go` (catches cutoff math, timezone boundaries, rounding, and filter propagation; misses HTTP serialization and UI rendering)
- **Approach:**
  1. Add `SettledDays int` (`json:"settledDays"`), `DailyAvgExpenseMinor *int64` (`json:"dailyAvgExpenseMinor"`), and `DailyAvgNetMinor *int64` (`json:"dailyAvgNetMinor"`) to `MonthlySpendingSummary`.
  2. Add a small helper that determines `settledDays` from `(month, len(agg.daily), now.In(loc))`: `0` for future months, `len(agg.daily)` for past months, and `now.Day() - 1` (clamped to `[0, len(agg.daily)]`) for the current month.
  3. When `settledDays > 0`, sum `ExpenseMinor` and `NetMinor` across `agg.daily[:settledDays]` and divide by `settledDays` using `math.Round` into `*int64` pointers. When `settledDays == 0` (or unconfigured), leave both pointers `nil`.
  4. Route `GetFilteredMonthlySpendingSummary` through a testable internal helper accepting `now time.Time` per KTD3.
- **Patterns to follow:** `GetFilteredMonthlySpendingSummary` and `aggregateSpendingRows` in `internal/domain/transactions.go`; table-driven tests in `internal/domain/transactions_summary_series_test.go`.
- **Test scenarios:**
  - **Happy path (mid-month current cycle):** With `now` on day 8 in configured timezone and expenses on days 1, 5, and 8, `SettledDays` is `7`, day 8's expense is excluded from the numerator, and `DailyAvgExpenseMinor` / `DailyAvgNetMinor` reflect days 1–7 divided by 7.
  - **Happy path (past cycle):** Viewing a prior month (e.g., 30-day or leap-year 29-day February) sets `SettledDays` to the full month length and divides full-month totals by that day count.
  - **Edge case (day 1 of current cycle):** With `now` on day 1 (even if transactions exist on day 1), `SettledDays` is `0` and both `DailyAvgExpenseMinor` and `DailyAvgNetMinor` are `nil`.
  - **Edge case (future cycle):** Viewing a month after `now` returns `SettledDays == 0` and `nil` averages.
  - **Edge case (negative Net spending/day):** When income on settled days exceeds expenses, `DailyAvgExpenseMinor` remains non-negative while `DailyAvgNetMinor` is negative and rounds symmetrically.
  - **Edge case (active filters):** Passing category or tag filters computes daily averages strictly from the filtered `DailySeries`.
- **Verification:** Go unit tests in `internal/domain` pass covering all 6 scenarios above.

### U2. Regenerate TypeScript API types

- **Goal:** Sync `lib/api/types.generated.ts` with the updated `MonthlySpendingSummary` Go struct.
- **Requirements:** R1, R3, R4 (KTD1, KTD2)
- **Dependencies:** U1
- **Files:**
  - Modify: `lib/api/types.generated.ts`
- **Approach:** Run the project's TypeScript type generator (`bun run generate:types`) and verify `MonthlySpendingSummary` includes `settledDays: number`, `dailyAvgExpenseMinor: number | null`, and `dailyAvgNetMinor: number | null`.
- **Patterns to follow:** `package.json` scripts `generate:types` and `check:types`.
- **Test scenarios:** Test expectation: none -- generated type definitions verified by `check:types` and `typecheck`.
- **Verification:** `bun run check:types` exits cleanly with zero drift.

### U3. Render Daily Average strip on the dashboard

- **Goal:** Display Expenses/day, Net spending/day, and the settled-day range (or empty state) in a dedicated strip directly below `MonthlySummary`.
- **Requirements:** R1, R3, R4, R5, R6
- **Dependencies:** U2
- **Files:**
  - Create: `components/dashboard/daily-average-strip.tsx`
  - Modify: `components/dashboard/dashboard-view-sections.tsx`
  - Test: `components/dashboard/daily-average-strip.test.ts` (catches settled-day range formatting, day-1/future empty-state copy, and signed currency formatting; misses visual layout/CSS regressions)
- **Approach:**
  1. Create `DailyAverageStrip` accepting `summary: MonthlySpendingSummary` and optional `activeFilterLabels?: string[]`.
  2. Extract a pure helper (e.g., `formatSettledRangeLabel`) to format the caption from `summary.month` and `summary.settledDays`: e.g., `Dec 1–7 · 7 settled days` when `settledDays > 1`, `Dec 1 · 1 settled day` when `settledDays === 1`, and an empty-state note (`Available tomorrow` on day 1 of the current cycle, or `No settled days yet` for future cycles) when `settledDays === 0`.
  3. Render both **Expenses/day** and **Net spending/day** side by side using `formatMinorCurrency` (with `tabular-nums`), showing `—` when the average is `null`.
  4. Mount `<DailyAverageStrip summary={summaryQuery.data} activeFilterLabels={activeFilterLabels} />` directly between `<MonthlySummary />` and `<DashboardCharts />` in `DashboardBody` (`components/dashboard/dashboard-view-sections.tsx`).
- **Patterns to follow:** `components/dashboard/monthly-summary.tsx` (Card styling, `formatMinorCurrency`, `tabular-nums`, filter suffix), `components/dashboard/breakdown-panels.test.ts` (pure helper unit tests).
- **Test scenarios:**
  - **Happy path (multi-day settled range):** `month: "2026-12"`, `settledDays: 7` formats range label as `Dec 1–7 · 7 settled days` and displays both formatted currency values.
  - **Edge case (single settled day):** `month: "2026-12"`, `settledDays: 1` formats singular label (`Dec 1 · 1 settled day`).
  - **Edge case (zero settled days — day 1 vs future):** `settledDays: 0` with `null` averages renders `—` for both figures and the appropriate empty-state note without throwing.
  - **Edge case (negative Net spending/day):** Negative `dailyAvgNetMinor` formats cleanly with a minus sign while `dailyAvgExpenseMinor` stays positive.
- **Verification:** Helper unit tests pass, `bun run typecheck` and `bun run lint` pass, and the dashboard renders the strip cleanly below `MonthlySummary`.

## Verification Contract

| Gate | Command | Scope |
|---|---|---|
| Go domain tests | `go test ./internal/domain/...` | U1 |
| TypeScript contract sync | `bun run check:types` | U2 |
| Frontend typecheck | `bun run typecheck` | U2, U3 |
| Frontend lint | `bun run lint` | U3 |
| Frontend unit tests | `bun test components/dashboard/daily-average-strip.test.ts` | U3 |
| Fallow audit | `fallow audit --format json --quiet --explain --gate-marker agent` | All units before commit |

## Definition of Done

- All 3 units (`U1`, `U2`, `U3`) are implemented and satisfy R1–R6.
- All verification gates in the Verification Contract pass.
- No abandoned or dead-end experimental code remains in the diff.
- `DashboardCharts` remains unchanged (no reference line added per R6).
