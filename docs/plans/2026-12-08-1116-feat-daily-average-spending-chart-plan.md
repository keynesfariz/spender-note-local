---
title: "feat: Add Daily Average Spending Trend Chart and Shared Flow Toggle"
date: 2026-12-08
type: feat
artifact_contract: ce-unified-plan/v1
product_contract_source: legacy-requirements
execution: code
origin: docs/daily-average-spending-chart-design.md
---

# feat: Add Daily Average Spending Trend Chart and Shared Flow Toggle

## Goal Capsule

- **Objective:** Users can see how their cumulative daily average spending, income, or net spending changes day by day across settled days in the selected spending cycle, directly inside the daily average card, controlled by a shared `Net | Expenses | Incomes` flow toggle.
- **Means:** Expand `DailyAverageStrip` with a compact Recharts trend line derived in the frontend from `MonthlySpendingSummary.dailySeries` sliced to `settledDays`, and lift the `BreakdownPanels` flow toggle to `DashboardView` so both the top toolbar and `BreakdownPanels` share one synced state.
- **Authority:** `docs/daily-average-spending-chart-design.md` is the product source of truth; repository conventions (`AGENTS.md`, `CONCEPTS.md`, Recharts/shadcn patterns in `components/dashboard/`) govern implementation details.
- **Execution profile:** Single PR, frontend-only (no Go backend or API schema changes), 4 dependency-ordered implementation units.
- **Stop conditions:** Stop and clarify if `MonthlySpendingSummary.dailySeries` ordering or timezone bucketing disagrees with `settledDays` in real fixtures, or if `Tooltip` primitive availability requires adding a new shadcn component.
- **Ownership:** Implementing agent (`ce-work`) completes all units, runs verification, and prepares the PR.

---

## Product Contract

### Summary

Expand `DailyAverageStrip` directly below `MonthlySummary` into a compact KPI + trend chart card that plots the **Cumulative daily average** across all **Settled days** in the selected spending cycle, controlled by a shared three-way `Net | Expenses | Incomes` toggle on the left side of the dashboard toolbar (with cycle, category, and tag filters moved to the right) and synced with `BreakdownPanels`.

### Problem Frame

`DailyAverageStrip` currently shows only static headline numbers (`Expenses / day` and `Net spending / day`). Users want to see how their average daily spending evolves each day over the cycle—including why it moved up or down on a given day—without losing the compact, at-a-glance dashboard layout.

### Terms

- **Settled days** — Days in the selected spending cycle up through yesterday (or all days for a past cycle), excluding today's unsettled transactions.
- **Cumulative daily average** — For day N of a spending cycle, the running total spent (or earned, or net) from day 1 through day N divided by N, truncated toward zero in integer minor units.

### Requirements

- R1. Compute the cumulative daily average series in the frontend from `MonthlySpendingSummary.dailySeries` sliced to `settledDays`, using `Math.trunc(cumTotal / dayIndex)` so the final settled point matches the backend's `dailyAvgExpenseMinor` and `dailyAvgNetMinor` identically (see origin: `docs/daily-average-spending-chart-design.md`).
- R2. Expand `DailyAverageStrip` to display all three KPIs (`Expenses / day`, `Incomes / day`, `Net spending / day`) in the card header, highlighting the active flow mode, with a compact (~140–160px) always-visible Recharts line chart below whenever `settledDays >= 1` (see origin: `docs/daily-average-spending-chart-design.md`).
- R3. Span the chart's X-axis across the full calendar month (`1..30/31`), stopping the plotted line at `settledDays` (leaving today and future days empty). Hide the chart area when `settledDays === 0` (keeping the compact strip with `—` and `No settled days yet`); render a single data point dot when `settledDays === 1` (see origin: `docs/daily-average-spending-chart-design.md`).
- R4. Display a custom hover tooltip on each settled day showing: (a) the cumulative daily average for that day, (b) the day-over-day delta vs the previous day (e.g., `+$3.10/day`, omitted or `—` on day 1), and (c) that day's individual expense, income, or net amount (see origin: `docs/daily-average-spending-chart-design.md`).
- R5. Place a three-way `Net | Expenses | Incomes` toggle (defaulting to `Expenses`) on the left side of `SpendingFiltersBar` (directly above `MonthlySummary`), with an info tooltip stating that `DashboardCharts` is not affected, and move the cycle picker, category filter, tag filter, and reset buttons to the right side so they align with the Transactions page toolbar (see origin: `docs/daily-average-spending-chart-design.md`).
- R6. Share the `Net | Expenses | Incomes` flow mode state between the top toolbar, `DailyAverageStrip`, and `BreakdownPanels` (`Net` maps to `BreakdownPanels`'s `combined` mode), keeping both the top toolbar toggle and `BreakdownPanels`'s local `Tabs` control rendered and synced to the same state (see origin: `docs/daily-average-spending-chart-design.md`).

### Scope Boundaries

- **In scope:** Frontend cumulative daily average helper and tests, expanded `DailyAverageStrip` KPI + Recharts line chart, shared `DashboardFlowMode` state in `DashboardView`, `SpendingFiltersBar` left/right layout with info tooltip, and controlled/synced `BreakdownPanels` mode prop.
- **Out of scope (non-goals):**
  - Go backend API or `MonthlySpendingSummary` schema changes — `dailySeries` already carries timezone-bucketed, filter-aware daily `expense_minor`, `income_minor`, and `net_minor`.
  - Filtering or modifying `DashboardCharts` — `DashboardCharts` intentionally continues showing Expenses, Income, and Net side-by-side.
  - Collapsible chart state or rolling 7-day moving average toggle — explicitly rejected during design.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Frontend derivation over backend API extension** (session-settled: user-approved — chosen over adding `dailyAvgSeries` to `MonthlySpendingSummary` in Go: avoids schema/codegen churn and payload duplication while matching Go's integer truncation toward zero via `Math.trunc`). Governs R1.
- KTD2. **Shared `DashboardFlowMode` (`"net" | "expenses" | "incomes"`) owned by `DashboardView`** (session-settled: user-directed — chosen over keeping `BreakdownPanels` isolated or filtering `DashboardCharts`: eliminates unlinked duplicate toggles while keeping `BreakdownPanels`'s local control synced for users scrolled down). Governs R5, R6.
- KTD3. **Full-month X-axis with null-padded unsettled days** (session-settled: user-approved — chosen over zooming X-axis to `1..settledDays`: keeps visual alignment with the daily bar chart directly below in `DashboardCharts` and shows month progress at a glance). Governs R3.
- KTD4. **Single-series Recharts `LineChart` per active mode inside `DailyAverageStrip`** (session-settled: user-approved — chosen over plotting Expenses and Net on one Y-axis: prevents negative net spending after payday from compressing the positive expense curve). Governs R2, R3, R4.

### High-Level Technical Design

```mermaid
flowchart TD
  DV["DashboardView (owns flowMode: 'expenses' | 'net' | 'incomes')"]
  SFB["SpendingFiltersBar (Left: FlowModeToggle + InfoTooltip | Right: Period + Filters)"]
  DAS["DailyAverageStrip (3 KPIs + buildDailyAverageSeries + Recharts LineChart)"]
  BP["BreakdownPanels (controlled flowMode synced with local Tabs)"]
  DC["DashboardCharts (unchanged)"]

  DV -- "flowMode, onFlowModeChange" --> SFB
  DV -- "summary, flowMode" --> DAS
  DV -- "summary" --> DC
  DV -- "summary, flowMode, onFlowModeChange" --> BP
```

### Assumptions

- `summary.dailySeries` is always ordered chronologically from day 1 through the last day of `summary.month` (verified in `internal/domain/transactions.go:initDailySpendingSeries`).
- `components/ui/tooltip.tsx` (or a simple accessible popover/title fallback if absent) is available in the existing shadcn UI component set; if `tooltip.tsx` is not yet installed, use the repo's existing tooltip/info pattern or add it cleanly.

---

## Implementation Units

### U1. Cumulative daily average series helper and unit tests

- **Goal:** Provide a pure, tested TypeScript helper that transforms `MonthlySpendingSummary.dailySeries` and `settledDays` into full-month chart points with cumulative averages, day-over-day deltas, and the cycle-to-date `Incomes / day` average.
- **Requirements:** R1, R3, R4
- **Dependencies:** None
- **Files:**
  - Create or modify: `components/dashboard/daily-average-strip.tsx` (or extract helper to `components/dashboard/daily-average-helpers.ts` if cleaner)
  - Modify: `components/dashboard/daily-average-strip.test.ts` (catches calculation, truncation, delta, and empty/single-day edge cases; misses visual Recharts rendering)
- **Approach:**
  1. Export a pure function `buildDailyAverageSeries(dailySeries, settledDays)` that iterates over `dailySeries` in order.
  2. For indices `0 .. settledDays - 1` (day number `n = i + 1`), accumulate running totals for `expense_minor`, `income_minor`, and `net_minor`, and compute `Math.trunc(cumTotal / n)` for each.
  3. Compute day-over-day delta for each metric (`currentAvg - prevAvg`, `null` on day 1).
  4. For indices `>= settledDays`, keep `date` and raw amounts for the full-month X-axis, setting all cumulative average and delta fields to `null` so Recharts stops the line at `settledDays`.
  5. Export a small helper to read the latest `dailyAvgIncomeMinor` (from the `settledDays - 1` point, or `null` when `settledDays <= 0`).
- **Patterns to follow:** `computeDailyAverages` in `internal/domain/transactions.go` (integer truncation toward zero), existing test style in `components/dashboard/daily-average-strip.test.ts` (`bun:test` / `node:assert/strict`).
- **Test scenarios:**
  - Happy path: 3 settled days of expenses and income in a 30-day month produce exact cumulative averages on days 1–3, correct day-over-day deltas (`null` on day 1, signed deltas on days 2–3), and `null` averages on days 4–30.
  - Negative net truncation: negative running net totals truncate toward zero via `Math.trunc` (e.g., `-500 / 3 = -166`, matching Go integer division, not `-167`).
  - Zero settled days (`settledDays === 0`): all points have `null` averages and `dailyAvgIncomeMinor` is `null`.
  - Single settled day (`settledDays === 1`): day 1 has cumulative average equal to day 1's amount and `null` delta; remaining days are `null`.
  - Past cycle (`settledDays === dailySeries.length`): every day in the month has a populated cumulative average.
- **Verification:** `bun test components/dashboard/daily-average-strip.test.ts` passes all scenarios.

### U2. Shared `DashboardFlowMode` state and synced `BreakdownPanels`

- **Goal:** Lift the `Net | Expenses | Incomes` flow mode into `DashboardView` (defaulting to `"expenses"` per R5) and wire `BreakdownPanels` to consume and update it while keeping its local `Tabs` control in sync.
- **Requirements:** R5, R6
- **Dependencies:** None
- **Files:**
  - Modify: `components/dashboard/dashboard-view-helpers.ts`
  - Modify: `components/dashboard/dashboard-view.tsx`
  - Modify: `components/dashboard/dashboard-view-sections.tsx`
  - Modify: `components/dashboard/breakdown-panels.tsx`
  - Modify or add tests: `components/dashboard/dashboard-view-helpers.test.ts` (catches mode mapping and default-value invariants; misses DOM interaction)
- **Approach:**
  1. Define `DashboardFlowMode = "net" | "expenses" | "incomes"` in `dashboard-view-helpers.ts` along with any mapping helper if `BreakdownPanels` retains `"combined"` internally (or migrate `BreakdownPanels` to accept `"net" | "expenses" | "incomes"` directly, displaying `"Net"` or `"Combined"` consistently).
  2. Hold `flowMode` state in `DashboardView` with initial value `"expenses"`.
  3. Pass `flowMode` and `onFlowModeChange` to `SpendingFiltersBar` and `DashboardBody` (which forwards them to `DailyAverageStrip` and `BreakdownPanels`).
  4. Update `BreakdownPanels` to accept controlled `mode` and `onModeChange` props (falling back to local state only if omitted) so switching either the top toggle or the Breakdowns toggle updates both immediately.
- **Patterns to follow:** `Tabs` / `TabsList` / `TabsTrigger` usage in `components/dashboard/breakdown-panels.tsx`.
- **Test scenarios:**
  - Default flow mode is `"expenses"`.
  - Mapping `"net"` ↔ `"combined"`, `"expenses"` ↔ `"expenses"`, and `"incomes"` ↔ `"incomes"` is lossless in both directions.
- **Verification:** Switching either toggle updates both controls and re-renders `BreakdownPanels` and `DailyAverageStrip` consistently; unit tests pass.

### U3. `SpendingFiltersBar` layout update with left-aligned flow toggle and info tooltip

- **Goal:** Reorganize `SpendingFiltersBar` so the shared `Net | Expenses | Incomes` toggle + info tooltip sit on the left (directly above `MonthlySummary`), and the cycle picker, category filter, tag filter, and reset buttons sit on the right.
- **Requirements:** R5, R6
- **Dependencies:** U2
- **Files:**
  - Modify: `components/dashboard/dashboard-view-sections.tsx`
- **Approach:**
  1. Update `SpendingFiltersBar` container to `flex flex-wrap items-center justify-between gap-3`.
  2. On the left side, render a compact `Tabs` (`Net | Expenses | Incomes`) wired to `flowMode` / `onFlowModeChange`, paired with a subtle info icon (`InfoIcon` from `lucide-react`) and tooltip stating that `DashboardCharts` is not affected by this toggle.
  3. On the right side, group the existing pill (`PeriodSelector`, category `ReportFilter`, tag `ReportFilter`) alongside `This month` and `Clear filters` buttons so they align with the Transactions page toolbar.
  4. Ensure clean wrapping on narrow/mobile viewports without horizontal overflow.
- **Patterns to follow:** `components/dashboard/breakdown-panels.tsx` (`Tabs`), `components/transactions/transactions-view.tsx` (right-aligned date/filter toolbar alignment).
- **Test scenarios:**
  - Test expectation: none -- pure layout and presentational wiring covered by typecheck, lint, and manual/visual verification in the browser.
- **Verification:** Typecheck passes; on desktop the toggle sits on the left above `MonthlySummary` and filters sit on the right; on narrow viewports both groups wrap cleanly; hovering/focusing the info icon shows the tooltip.

### U4. Expanded `DailyAverageStrip` with 3 KPIs, compact trend chart, and delta tooltip

- **Goal:** Render all three daily average KPIs (`Expenses / day`, `Incomes / day`, `Net spending / day`) in `DailyAverageStrip` with active-mode highlighting, and display the compact Recharts `LineChart` with custom delta tooltip whenever `settledDays >= 1`.
- **Requirements:** R1, R2, R3, R4
- **Dependencies:** U1, U2
- **Files:**
  - Modify: `components/dashboard/daily-average-strip.tsx`
- **Approach:**
  1. Extend `DailyAverageStrip` props to accept `flowMode: DashboardFlowMode`.
  2. Compute the series via `useMemo(() => buildDailyAverageSeries(summary.dailySeries, summary.settledDays), ...)` and derive `dailyAvgIncomeMinor`.
  3. Update the header KPI grid to 3 columns (`Expenses / day`, `Incomes / day`, `Net spending / day`), visually emphasizing the active `flowMode` KPI (e.g., subtle foreground/ring contrast while keeping the other two readable).
  4. When `summary.settledDays >= 1`, render a compact (~148px height) Recharts `LineChart` inside `ChartContainer` below the header:
     - X-axis over the full `dailySeries` using day-of-month ticks (`1..31`), matching `DashboardCharts`.
     - Y-axis formatted with `formatMinorCompact`.
     - Single `Line` for the active `flowMode` (`connectNulls={false}` so the line stops at `settledDays`), with color matching existing dashboard tokens (`var(--peach)` for expenses, `var(--mint)` for incomes, `var(--primary)` for net).
     - Show dot when `settledDays === 1` (`dot={summary.settledDays === 1 ? { r: 3 } : false}`, `activeDot={{ r: 4 }}`).
     - Custom tooltip component displaying the date, cumulative average, signed day-over-day delta (e.g., `+$3.10/day`, hidden or `—` on day 1), and that day's individual amount.
  5. When `summary.settledDays === 0`, omit the chart area so the card stays compact with `—` and `No settled days yet`.
- **Patterns to follow:** `components/dashboard/dashboard-charts.tsx` (`ChartContainer`, `ChartTooltip`, `ChartTooltipContent`, `formatDayTick`, `formatMinorCompact`, `formatMinorCurrency`, color tokens).
- **Test scenarios:**
  - Test expectation: none -- data transformation is unit-tested in U1; Recharts SVG rendering and responsive layout are verified via typecheck, build, and browser inspection.
- **Verification:** Typecheck passes; chart renders for `settledDays >= 1`, shows a single dot on `settledDays === 1`, hides on `settledDays === 0`, switches series cleanly when toggling `Net | Expenses | Incomes`, and tooltip shows cumulative average + day-over-day delta + day's amount.

---

## Verification Contract

- **Unit tests:** `bun test components/dashboard/daily-average-strip.test.ts` (and any new helper test file in `components/dashboard/`).
- **Typecheck & lint:** `bun run typecheck` (or `npx tsc --noEmit`) and `bun run lint`.
- **Code health gate:** `fallow audit --format json --quiet --explain --gate-marker agent` (per `AGENTS.md`).
- **Browser check:** Verify the dashboard on current cycle (`settledDays >= 1`), day 1 / future cycle (`settledDays === 0`), past cycle (full month), and mobile viewport width.

---

## Definition of Done

- All 4 implementation units (U1–U4) are implemented and verified.
- Cumulative daily average on the final settled day matches `summary.dailyAvgExpenseMinor` and `summary.dailyAvgNetMinor` exactly (including negative net values).
- `Net | Expenses | Incomes` toggle sits on the left of `SpendingFiltersBar` with the `DashboardCharts` info tooltip, filters sit on the right, and `BreakdownPanels` stays synced.
- All unit tests, typecheck, lint, and `fallow audit` pass with no new failures.
