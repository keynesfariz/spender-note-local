---
title: Dashboard Charts and Net Breakdowns - Plan
type: feat
date: 2026-11-30
topic: dashboard-charts-and-net-breakdowns
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Dashboard Charts and Net Breakdowns - Plan

## Goal Capsule

- **Objective:** Give the user an accurate, at-a-glance view of net spending across categories, tags, and accounts (including reimbursements recorded as income) alongside daily and multi-month cashflow trends on the dashboard.
- **Means:** Extend the monthly spending summary contract with per-row expense/income/net totals and daily/6-month series, install shadcn's chart primitive, and render two side-by-side charts above mode-switched breakdown panels (KTD1, KTD3, KTD4).
- **Authority Hierarchy:** Product Contract governs user-facing behavior and scope; Planning Contract governs technical design and sequencing within those constraints; Implementation Units execute both without expanding scope.
- **Execution Profile:** Single PR (`U1` → `U2` → `U3` / `U4` in parallel).
- **Stop Conditions:** Stop and escalate if `shadcn` chart installation conflicts with `@base-ui/react` or `recharts ^3.11.3` peer versions, or if existing summary consumers break when `SpendingGroupRow` fields are extended.
- **Open Blockers:** None.

---

## Product Contract

### Summary

Add two side-by-side cashflow charts right below the monthly KPI summary—one for daily spending and income within the selected spending cycle and one for a 6-month rolling trend—followed by Category, Tag, and Account breakdowns controlled by a single shared mode switch (`Combined` | `Expenses` | `Incomes`, defaulting to `Combined`). In `Combined` mode, each breakdown row leads with its net amount alongside the underlying expense and income figures.

### Problem Frame

When checking a spending cycle today, the dashboard's Category, Tag, and Account breakdowns only aggregate gross expenses. When the user fronts a group expense such as dining or entertainment and friends pay them back under the same category and tag, those breakdowns overstate what the user actually spent. The dashboard also shows only single-month totals, leaving the user without a visual sense of how spending and income unfold across the month or compare against recent months.

### Key Decisions

- **Side-by-side dual charts above breakdowns** — Both time-series charts sit visible at once between the monthly summary and the breakdown panels so trends are scannable without extra tab clicks. Governs R1, R2.
- **Single shared breakdown mode switch defaulting to `Combined`** — One control switches Category, Tag, and Account panels together so all three panels always tell a consistent story, leading with net spending by default. Governs R5, R6.
- **Net primary figure with expense/income subtext in `Combined` mode** — Leading with net spending while keeping gross expense and income visible on the same row solves the friend-reimbursement use case without hiding gross activity. Governs R7, R8.
- **Keep transfers and foreign currencies excluded** — Preserves the canonical Net spending definition in `CONCEPTS.md` and avoids mixing currencies in charts or breakdowns. Governs R10, R11.

### Requirements

**Charts**

- R1. Place two side-by-side chart cards directly below the monthly KPI summary and above the breakdown panels, stacking vertically on narrow viewports.
- R2. Render a **This Month** chart showing daily expenses and income across the selected spending cycle, built with shadcn's chart component.
- R3. Render a **6-Month Trend** chart showing monthly expenses, income, and net spending for the six consecutive spending cycles ending at the selected month, built with shadcn's chart component.
- R4. Display an informative empty state inside a chart card when no qualifying local-currency transactions exist for the active month and filters.

**Breakdown Modes**

- R5. Provide a single shared mode switch (`Combined`, `Expenses`, `Incomes`) above the Category, Tag, and Account breakdown panels that defaults to `Combined`.
- R6. Switching the mode updates all three breakdown panels (Category, Tag, and Account) together.
- R7. In `Combined` mode, display each row's net amount (`expenses - income`) as the primary figure alongside its underlying expense and income amounts.
- R8. In `Combined` mode, format rows where income exceeds expenses with an explicit signed net value so net inflow is visually distinct from net outflow.
- R9. In `Expenses` mode, show only expense totals per row (matching existing behavior); in `Incomes` mode, show only income totals per row.

**Filtering and Scope Consistency**

- R10. Apply active dashboard category and tag filters to both charts and all three breakdown modes, matching the monthly KPI summary.
- R11. Exclude transfers and credit card payments, and aggregate local-currency transactions only, across both charts and all three breakdown modes.

### Acceptance Examples

- AE1. **Friend reimbursement in `Combined` mode**
  - **Covers:** R5, R7, R9
  - **Given:** The selected spending cycle has a Rp 400,000 expense and a Rp 300,000 income both assigned to category `Dining` and tag `friends`.
  - **When:** The user opens the dashboard (default `Combined` mode).
  - **Then:** The `Dining` category row and `friends` tag row each display Rp 100,000 as the primary net figure alongside Rp 400,000 expenses and Rp 300,000 income; switching to `Expenses` shows Rp 400,000 and switching to `Incomes` shows Rp 300,000.

- AE2. **Net inflow row in `Combined` mode**
  - **Covers:** R7, R8
  - **Given:** The selected spending cycle has Rp 0 expenses and Rp 10,000,000 income in category `Salary` (or a reimbursement received in a later month than the original expense).
  - **When:** The user views breakdowns in `Combined` mode.
  - **Then:** The row displays a clearly signed net inflow value alongside its expense and income amounts so it is not mistaken for net spending.

- AE3. **Active category or tag filter**
  - **Covers:** R2, R3, R10
  - **Given:** The user selects a category or tag filter on the dashboard.
  - **When:** The dashboard refreshes.
  - **Then:** Both the **This Month** daily chart and the **6-Month Trend** chart reflect only transactions matching the active filter, consistent with the KPI summary and breakdowns.

- AE4. **Transfers and card payments excluded**
  - **Covers:** R11
  - **Given:** The selected spending cycle includes internal transfers and credit card payments.
  - **When:** The user views either chart or any breakdown mode (`Combined`, `Expenses`, `Incomes`).
  - **Then:** Transfers and credit card payments are excluded from all chart series and breakdown rows.

### Scope Boundaries

- **Deferred:** Visual breakdown charts (donut or bar charts for Category, Tag, or Account) — kept out to preserve dashboard scannability.
- **Deferred:** Standalone Income vs. Expense ratio widget — already covered by the KPI summary and the two trend charts.
- **Deferred:** Click-through navigation from chart bars or breakdown rows into pre-filtered `/transactions` views.
- **Out of scope:** Foreign-currency conversion or multi-currency charting.

### Sources / Research

- `CONCEPTS.md` — canonical definitions of **Spending cycle** and **Net spending** (expenses minus income; transfers and credit card payments excluded).
- `docs/plans/2026-11-26-0804-feat-monthly-spending-income-and-transfers-plan.md` — prior monthly summary rules and category/tag filter semantics.
- `docs/plans/2026-11-28-1636-refactor-remove-transaction-merchant-plan.md` — `byTag` breakdown semantics and multi-tag overlap behavior.
- `components/dashboard/dashboard-view.tsx`, `components/dashboard/monthly-summary.tsx`, `components/dashboard/breakdown-panels.tsx` — current dashboard composition.
- `internal/domain/transactions.go` — current `GetFilteredMonthlySpendingSummary` aggregation (currently expense-only for `byCategory`, `byTag`, `byAccount`).
- `package.json` & `app/globals.css` — `recharts` and `--chart-1..5` theme tokens are already present; shadcn `chart` component is not yet installed in `components/ui/`.

---

## Planning Contract

Product Contract preservation: Product Contract unchanged.

### Key Technical Decisions

- KTD1. **Extend `MonthlySpendingSummary` in place rather than adding separate chart endpoints.** Returning enriched breakdown rows plus `dailySeries` and `monthlyTrend` from `/api/spending/summary` keeps month, timezone, category, and tag filters atomic in one request and avoids client waterfall states. Governs R2, R3, R10, R11.
- KTD2. **Carry `expense_minor`, `income_minor`, `net_minor`, `expense_count`, and `income_count` on `SpendingGroupRow` while keeping `total_minor` and `count` aligned.** Keeping `total_minor` equal to `expense_minor` preserves backward compatibility for any existing test assertions while enabling client-side filtering and sorting across `Combined`, `Expenses`, and `Incomes` without extra round-trips. Governs R5, R6, R7, R9.
- KTD3. **Zero-fill daily and 6-month series on the Go backend in the app's configured timezone.** Bucketing `occurred_at_utc` into local calendar dates (`YYYY-MM-DD`) and local months (`YYYY-MM`) on the backend guarantees identical timezone boundaries to `GetMonthUtcBounds` and gives Recharts continuous axes. Governs R2, R3, R4, R11.
- KTD4. **Install shadcn's `chart` primitive (`components/ui/chart.tsx`) and reuse existing `--chart-1..5` CSS tokens.** `recharts ^3.11.3`, `shadcn ^4.23.1`, and `--chart-1..5` tokens in `app/globals.css` are already present, so installing `chart.tsx` via shadcn CLI follows the repo's `base-maia` component setup with no new charting dependency. Governs R1, R2, R3.
- KTD5. **Client-side mode filtering and sorting in `BreakdownPanels`.** `Combined` shows all rows with `expense_count + income_count > 0` sorted by `net_minor DESC` (tie-break label/key); `Expenses` filters to `expense_count > 0` sorted by `expense_minor DESC`; `Incomes` filters to `income_count > 0` sorted by `income_minor DESC`. Governs R5, R6, R7, R8, R9.

### High-Level Technical Design

```mermaid
flowchart TB
  DB[(SQLite transactions & tags)] --> Domain["internal/domain/transactions.go\nGetFilteredMonthlySpendingSummary"]
  Domain -->|"Single JSON payload:\nKPIs + byCategory/byTag/byAccount\n+ dailySeries + monthlyTrend"| API["app/api/spending/summary/route.go"]
  Domain -.->|"bun run generate:types"| Types["lib/api/types.generated.ts"]
  API --> View["components/dashboard/dashboard-view.tsx"]
  Types --> View
  View --> KPI["MonthlySummary"]
  View --> Charts["DashboardCharts\n(This Month Daily | 6-Month Trend)"]
  View --> Panels["BreakdownPanels\n(Shared Mode Switch: Combined | Expenses | Incomes)"]
```

### Implementation Constraints & Assumptions

- **Single SQLite query for 6-month window or one extra bounded query:** The 6-month trend window spans `[selectedMonth - 5 months, selectedMonth]` using `GetMonthUtcBounds` in the configured timezone, applying the same `transactionTaxonomyFilters(category, tag)` and `t.kind IN ('expense', 'income')` + local-currency rules as the selected month.
- **Formatting helper reuse:** Use `formatMinorCurrency` and `formatSignedMinor` from `lib/format.ts` for net inflow/outflow display in `Combined` mode and chart tooltips.

---

## Implementation Units

### U1. Extend Go spending summary domain with net breakdowns and chart series

- **Goal:** Enrich `GetFilteredMonthlySpendingSummary` so `byCategory`, `byTag`, and `byAccount` include both expense and income totals/counts, and add zero-filled `dailySeries` (selected month) and `monthlyTrend` (6-month window ending at selected month).
- **Requirements:** R2, R3, R4, R7, R9, R10, R11 (AE1, AE2, AE3, AE4)
- **Dependencies:** None
- **Files:**
  - Modify: `internal/domain/transactions.go`
  - Modify: `internal/domain/transactions_test.go` (catches backend aggregation, timezone bucketing, filter intersection, and transfer/foreign-currency exclusion; misses UI rendering)
- **Approach:**
  1. Extend `SpendingGroupRow` per KTD2 with `ExpenseMinor`, `IncomeMinor`, `NetMinor`, `ExpenseCount`, and `IncomeCount` while keeping `TotalMinor` and `Count`.
  2. Update the selected-month loop in `GetFilteredMonthlySpendingSummary` so local-currency `income` rows also populate `catMap`, `acctMap`, and `tagMap` (loading tags for both expense and income transaction IDs), keeping transfers and foreign-currency rows excluded per R11.
  3. Add `DailySpendingPoint` (`date`, `expense_minor`, `income_minor`, `net_minor`) and `MonthlyTrendPoint` (`month`, `expense_minor`, `income_minor`, `net_minor`) to `MonthlySpendingSummary`.
  4. Bucket selected-month local-currency rows by local calendar date in `tz` and zero-fill every day of `month` per KTD3.
  5. Query local-currency `expense` and `income` rows across the 6-month window ending at `month` with the same `transactionTaxonomyFilters(category, tag)` and zero-fill all 6 months per KTD3.
- **Patterns to follow:** Existing `GetFilteredMonthlySpendingSummary`, `GetMonthUtcBounds`, `transactionTaxonomyFilters`, and `loadTransactionTagsByTxID` in `internal/domain/transactions.go`.
- **Test scenarios:**
  - Covers AE1: Expense (400k) and income (300k) sharing category `Dining` and tag `friends` produce `expense_minor=400000`, `income_minor=300000`, `net_minor=100000` on both `byCategory` and `byTag`.
  - Covers AE2: Income-only category `Salary` (10M) produces `expense_minor=0`, `income_minor=10000000`, `net_minor=-10000000`.
  - Covers AE3: Active category and/or tag filter restricts `dailySeries` and `monthlyTrend` identically to KPI totals.
  - Covers AE4: Transfers, credit card payments, and foreign-currency transactions are excluded from `byCategory`, `byTag`, `byAccount`, `dailySeries`, and `monthlyTrend`.
  - Edge case: Empty month returns zero-filled `dailySeries` (exact day count for the month, including leap-year/28-day February) and 6 zero-filled `monthlyTrend` entries.
  - Edge case: Transactions near midnight UTC bucket into the correct local calendar day and month in the configured timezone.
- **Verification:** `go test ./internal/domain/...` passes with all new and existing tests green.

### U2. Regenerate TypeScript API types and install shadcn chart component

- **Goal:** Sync `lib/api/types.generated.ts` with the updated Go structs and add shadcn's `chart` UI primitive to `components/ui/chart.tsx`.
- **Requirements:** R2, R3
- **Dependencies:** U1
- **Files:**
  - Modify: `lib/api/types.generated.ts`
  - Create: `components/ui/chart.tsx`
- **Approach:**
  1. Run `bun run generate:types` to regenerate `lib/api/types.generated.ts` from `cmd/gen-ts-types`.
  2. Install shadcn's `chart` component using the repo's `shadcn` CLI (`components.json` `base-maia` style) into `components/ui/chart.tsx` per KTD4.
- **Execution note:** Pure type-gen and UI primitive scaffolding; verify via `bun run check:types` and `bun run typecheck`.
- **Patterns to follow:** Existing `components/ui/*.tsx` components and `cmd/gen-ts-types/main.go`.
- **Test scenarios:** Test expectation: none -- generated types and upstream shadcn UI primitive with no custom business logic.
- **Verification:** `bun run check:types` and `bun run typecheck` pass with zero errors.

### U3. Build side-by-side This Month and 6-Month Trend dashboard charts

- **Goal:** Create `DashboardCharts` rendering the **This Month** daily chart and **6-Month Trend** chart side by side below `MonthlySummary`.
- **Requirements:** R1, R2, R3, R4, R10, R11 (AE3, AE4)
- **Dependencies:** U2
- **Files:**
  - Create: `components/dashboard/dashboard-charts.tsx`
  - Modify: `components/dashboard/dashboard-view.tsx`
- **Approach:**
  1. Build `DashboardCharts` as a responsive 2-column grid (`grid gap-4 lg:grid-cols-2`) placed between `<MonthlySummary />` and `<BreakdownPanels />` in `DashboardView` per R1.
  2. Render **This Month** using `ChartContainer`, `ChartTooltip`, `ChartTooltipContent`, and Recharts `BarChart` (expenses and income bars per day) with formatted currency tooltips (`formatMinorCurrency`).
  3. Render **6-Month Trend** using `ChartContainer`, `ChartTooltip`, `ChartTooltipContent`, and Recharts `ComposedChart` (or grouped `BarChart` with `Line` for net spending) showing monthly expenses, income, and net spending across the 6 months.
  4. Detect empty series (all points zero for expenses and income) and render a clean empty-state message inside the card per R4.
- **Patterns to follow:** `components/dashboard/monthly-summary.tsx`, `components/ui/card.tsx`, and `lib/format.ts` (`formatMinorCurrency`, `formatSignedMinor`).
- **Test scenarios:**
  - Happy path: Both charts render side by side on desktop and stack vertically on mobile with formatted tooltips for expenses, income, and net spending.
  - Edge case: When all points in `dailySeries` or `monthlyTrend` are zero, the chart card displays its empty state instead of an empty axis.
  - Integration: Changing the month, category, or tag filter in `DashboardView` updates both charts via the single `monthlySummaryQuery` response.
- **Verification:** `bun run typecheck`, `bun run lint`, and `bun run build` pass; visual check confirms both charts render cleanly in light and dark themes.

### U4. Upgrade BreakdownPanels with shared Combined / Expenses / Incomes mode switch

- **Goal:** Add a single shared mode switch (`Combined` | `Expenses` | `Incomes`, defaulting to `Combined`) controlling Category, Tag, and Account panels, with net-primary + expense/income subtext in `Combined` mode.
- **Requirements:** R5, R6, R7, R8, R9, R10, R11 (AE1, AE2, AE4)
- **Dependencies:** U2
- **Files:**
  - Modify: `components/dashboard/breakdown-panels.tsx`
- **Approach:**
  1. Add local state `mode` (`"combined" | "expenses" | "incomes"`, default `"combined"`) and render a shared segmented control (`Tabs` from `components/ui/tabs.tsx`) above the 3-column breakdown grid per R5, R6.
  2. Derive per-panel filtered and sorted rows per KTD5.
  3. Update panel titles and empty states dynamically for the active mode (e.g., `By category` / `Expenses by category` / `Incomes by category`).
  4. In `Combined` mode, render `net_minor` as the primary right-aligned figure (using `formatSignedMinor` or explicit inflow sign/styling when `net_minor < 0` per R8) and display `Exp … · Inc …` subtext alongside transaction count per R7.
  5. In `Expenses` and `Incomes` modes, display the mode's single amount and transaction count per R9.
- **Patterns to follow:** `components/ui/tabs.tsx`, `components/dashboard/breakdown-panels.tsx`, and `lib/format.ts` (`formatMinorCurrency`, `formatSignedMinor`).
- **Test scenarios:**
  - Covers AE1: Default `Combined` mode shows net Rp 100,000 primary with Exp Rp 400,000 · Inc Rp 300,000 subtext; switching to `Expenses` shows Rp 400,000; switching to `Incomes` shows Rp 300,000.
  - Covers AE2: Income-only row (`net_minor < 0`) displays a clearly signed net inflow value distinct from net spending.
  - Edge case: Switching to `Incomes` when no income transactions exist shows mode-appropriate empty text in all three panels.
- **Verification:** `bun run typecheck`, `bun run lint`, and `bun run build` pass; switching modes updates all three panels consistently.

---

## Verification Contract

| Gate | Command | What it proves |
|---|---|---|
| Go domain tests | `go test ./internal/domain/...` | Net breakdown aggregation, timezone daily bucketing, 6-month trend window, category/tag filter parity, transfer & foreign-currency exclusion |
| Generated TS type check | `bun run check:types` | `lib/api/types.generated.ts` is in sync with Go structs |
| TypeScript typecheck | `bun run typecheck` | All dashboard components and chart props type-check cleanly |
| Lint | `bun run lint` | ESLint & Tailwind class rules pass |
| Production build | `bun run build` | Next.js production bundle compiles cleanly with Recharts & shadcn chart |

---

## Definition of Done

- All four implementation units (`U1`–`U4`) are implemented and satisfy `R1`–`R11` and `AE1`–`AE4`.
- All five gates in the Verification Contract pass without errors.
- No abandoned-attempt code, unused helpers, or dead chart prototypes remain in the diff.
