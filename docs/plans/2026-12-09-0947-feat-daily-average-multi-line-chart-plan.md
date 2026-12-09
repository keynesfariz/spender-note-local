---
title: Multi-Line Daily Average Chart - Plan
type: feat
date: 2026-12-09
origin: docs/daily-average-multi-line-design.md
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Multi-Line Daily Average Chart - Plan

## Goal Capsule

- **Objective:** Users can compare their daily average net spending, expenses, and incomes at a glance in the Daily Average chart without switching tabs, while still using the shared flow toggle to focus a metric and filter Breakdowns.
- **Means:** Plot all three cumulative daily average lines simultaneously as solid strokes in an `h-44` `DailyAverageStrip` chart, dim non-active lines based on the shared `FlowModeTabs` selection, align KPI/tooltip order to `Net`, `Expenses`, `Incomes`, and expand the hover tooltip to show all three averages (KTD1, KTD2).
- **Authority:** `docs/daily-average-multi-line-design.md` (session-settled design decisions) > Product Contract > Planning Contract > Implementation Units.
- **Execution profile:** Lightweight, single PR, frontend-only (`components/dashboard/daily-average-strip.tsx` and `components/dashboard/daily-average-strip.test.ts`).
- **Stop conditions:** Stop if `ChartConfig` or Recharts `Line` styling requires changes outside `components/dashboard/daily-average-strip.tsx`, or if `bun run lint` / `bun test` reveals regressions in `BreakdownPanels` or `FlowModeTabs`.
- **Owner:** `ce-work` implements and verifies locally; user reviews and merges.

## Product Contract

### Summary

Update `DailyAverageStrip` so its trend chart (`h-44`) always plots all three cumulative daily average lines (`Net`, `Expenses`, and `Incomes`) together as solid strokes, using the existing `Net | Expenses | Incomes` toolbar toggle to highlight the active line (`100%` opacity, `2.5px` stroke, painted on top) and dim the other two (`50%` opacity, `2px` stroke). Align the KPI header and hover tooltip to `Net`, `Expenses`, `Incomes` order, and expand the hover tooltip to list all three cumulative averages alongside the active mode's day-over-day delta and day total.

### Problem Frame

`DailyAverageStrip` currently plots only the single line matching the active `Net | Expenses | Incomes` tab, forcing users to toggle back and forth to compare their daily average pace across net, expenses, and incomes. Because all three cumulative series are already computed in the component, plotting them together removes the tab-switching friction without changing the toolbar layout or `BreakdownPanels` behavior.

### Key Decisions

- **Always plot all 3 lines in Daily Average while keeping the 3-way shared toggle** (session-settled: user-directed — chosen over isolating Expenses/Incomes on their tabs, adding a 4th `All` tab, or decoupling the toggle: lets users see all three averages at all times without crowding the toolbar or breaking the shared-scope mental model with Breakdowns). Governs R1, R2.
- **Render all 3 lines as solid strokes** (session-settled: user-directed — updated from dashed `Net` after visual review: solid strokes with `2.5px`/`1.0` active vs `2px`/`0.5` inactive emphasis read cleaner in the `h-44` chart). Governs R3, R4.
- **Keep the first tab labeled `Net` and align KPI/tooltip order** (session-settled: user-directed — chosen over `All / Net` or `Overview`, with `KPI_ORDER` updated to `["net", "expenses", "incomes"]` to match the toolbar toggle). Governs R2, R5.
- **Dim non-active lines on every tab** (session-settled: user-directed — `1.0` opacity / `2.5px` active vs `0.5` opacity / `2px` inactive on every tab: matches the KPI header's active highlight while keeping inactive lines readable). Governs R4.
- **Show all 3 cumulative averages in the hover tooltip with active-mode delta and day total** (session-settled: user-approved — chosen over all-3-deltas or active-only tooltip: lets users read every plotted line at the hovered date without making the tooltip tall). Governs R5.

### Requirements

- R1. `DailyAverageStrip` renders all three cumulative daily average lines (`cumAvgExpenseMinor`, `cumAvgIncomeMinor`, `cumAvgNetMinor`) whenever `summary.settledDays >= 1` and `series.length > 0`.
- R2. `FlowModeTabs` retains its existing three tabs (`Net | Expenses | Incomes`) and shared-scope behavior with `BreakdownPanels` without label or layout changes.
- R3. All three lines (`Net`, `Expenses`, `Incomes`) render as solid strokes (`strokeDasharray: undefined`) using the existing semantic colors in `FLOW_SERIES_CONFIG`, inside an `h-44` `ChartContainer`.
- R4. On every tab (`net`, `expenses`, `incomes`), the active mode's line renders at full opacity (`1`) with `strokeWidth={2.5}`, while the two non-active lines render dimmed (`strokeOpacity={0.5}`) with `strokeWidth={2}`; the active line renders last in SVG paint order so it sits on top when lines overlap.
- R5. `DailyAverageTooltip` displays the hovered date, all three cumulative daily averages in `Net`, `Expenses`, `Incomes` order (matching the KPI header, with color dots and the active mode's row bolded/emphasized), followed by the active mode's day-over-day delta (when non-null) and that day's raw total.

### Scope Boundaries

- **In scope:** `DailyAverageStrip` chart lines, `ChartConfig`, `DailyAverageTooltip`, and unit tests in `components/dashboard/daily-average-strip.test.ts`.
- **Out of scope:** Backend API changes, `FlowModeTabs` label or layout changes, `BreakdownPanels` behavior, and `DashboardCharts`.
- **Considered and not built:** Clickable KPI headers to toggle individual line visibility — skipped because dimming via the existing toolbar toggle already provides focus without adding a second interactive control; revisit only if users report clutter on tight `h-37` charts.

## Planning Contract

### Key Technical Decisions

- KTD1. **Derive per-line visual props from a pure helper function** — Extract a small exported helper (e.g., `getDailyAverageLineProps(mode, activeFlowMode, settledDays)`) in `components/dashboard/daily-average-strip.tsx` that returns `strokeWidth`, `strokeOpacity`, `strokeDasharray`, and render order (inactive modes first, active mode last). Keeping this pure makes the multi-line styling and z-ordering directly unit-testable under `node:test` without introducing a DOM test runner. Governs R1, R3, R4.
- KTD2. **Register all three series in `ChartConfig` and extract tooltip row data via a pure helper** — Populate `chartConfig` with all three `FLOW_SERIES_CONFIG` entries (`cumAvgExpenseMinor`, `cumAvgIncomeMinor`, `cumAvgNetMinor`) and compute tooltip rows in a small exported helper (e.g., `buildDailyAverageTooltipModel(point, flowMode, currency)`) so `DailyAverageTooltip` stays declarative and its multi-series formatting is directly unit-testable. Governs R5.

### Sources & Research

- `components/dashboard/daily-average-strip.tsx` — already computes all three series (`buildDailyAverageSeries`) and defines `FLOW_SERIES_CONFIG` (`--peach`, `--mint`, `--primary`) and `KPI_ORDER` (`["expenses", "incomes", "net"]`).
- `components/dashboard/dashboard-view-sections.tsx` — renders `FlowModeTabs` with its shared-scope tooltip; no changes needed.
- `components/dashboard/daily-average-strip.test.ts` — uses `node:test` + `node:assert/strict` for pure helper tests.

## Implementation Units

### U1. Multi-line chart rendering and active-mode emphasis

- **Goal:** Plot all three cumulative daily average lines as solid strokes in an `h-44` `DailyAverageStrip` chart with active-mode opacity/stroke emphasis, `Net | Expenses | Incomes` KPI ordering, and active-on-top SVG paint order.
- **Requirements:** R1, R2, R3, R4
- **Dependencies:** None
- **Files:**
  - Modify: `components/dashboard/daily-average-strip.tsx`
  - Test: `components/dashboard/daily-average-strip.test.ts` (unit-tests the pure line-prop and ordering helper; does not mount Recharts SVG in jsdom)
- **Approach:**
  1. Update `KPI_ORDER` to `["net", "expenses", "incomes"]` and populate `CHART_CONFIG` with all three series from `FLOW_SERIES_CONFIG`.
  2. Add a pure helper per KTD1 (`getDailyAverageLineSpecs`) that orders the three `DashboardFlowMode` entries with inactive modes first and the active `flowMode` last, and computes per-mode stroke props: `strokeWidth` (`2.5` active, `2` inactive), `strokeOpacity` (`1` active, `0.5` inactive), and `strokeDasharray: undefined` (solid strokes).
  3. Render one Recharts `<Line>` per mode in that order inside an `h-44` `<ChartContainer>`, preserving `connectNulls={false}`, `isAnimationActive={false}`, `SINGLE_DAY_DOT` when `summary.settledDays === 1`, and `ACTIVE_DOT` on the active line.
- **Patterns to follow:** Existing `FLOW_SERIES_CONFIG` and `KPI_ORDER` in `components/dashboard/daily-average-strip.tsx`.
- **Test scenarios:**
  - Active `net` mode: `net` renders last with `strokeWidth: 2.5`, `strokeOpacity: 1`, and solid stroke; `expenses` and `incomes` render before it with `strokeWidth: 2`, `strokeOpacity: 0.5`, and solid stroke.
  - Active `expenses` mode: `expenses` renders last at full opacity (`2.5px`, solid); `net` and `incomes` render before it (`2px`, `0.5` opacity, solid).
  - Active `incomes` mode: `incomes` renders last at full opacity (`2.5px`, solid); `net` and `expenses` are dimmed (`2px`, `0.5` opacity).
- **Verification:** Helper tests pass, all three solid lines render in `DailyAverageStrip` (`h-44`) with active-mode highlighting, and `FlowModeTabs` / `BreakdownPanels` remain unchanged.

### U2. Multi-series hover tooltip and test coverage

- **Goal:** Update `DailyAverageTooltip` to display all three cumulative daily averages (active mode emphasized) plus the active mode's day-over-day delta and day total, backed by unit tests.
- **Requirements:** R5
- **Dependencies:** U1
- **Files:**
  - Modify: `components/dashboard/daily-average-strip.tsx`
  - Test: `components/dashboard/daily-average-strip.test.ts` (unit-tests the tooltip model helper; visual layout verified in browser)
- **Approach:**
  1. Add a pure helper per KTD2 that takes a `DailyAveragePoint`, `flowMode`, and `currency`, returns `null` if the hovered point is unsettled (`cumAvgExpenseMinor === null`), and otherwise returns the ordered list of 3 average rows (`KPI_ORDER`, each with `mode`, `label`, `formattedValue`, `dotClass`, and `isActive`), plus the active mode's `deltaText` and `dayLabel` / `formattedDayAmount`.
  2. Update `DailyAverageTooltip` to render the three average rows with their semantic color dots (bolding the active row's label and value, dimming inactive rows slightly), followed by the existing `vs prev day` delta row (when non-null) and the separated day-total footer row.
- **Patterns to follow:** Existing `DailyAverageTooltip` markup and `KPI_ORDER` dot styling in `components/dashboard/daily-average-strip.tsx`.
- **Test scenarios:**
  - Settled day with `flowMode: "net"`: returns all 3 formatted averages with `net` marked `isActive: true`, plus `deltaNetMinor` formatted as signed `/day` and `net_minor` as day total.
  - Settled day 1 (no previous day): returns all 3 formatted averages with `deltaText: null` and the active mode's day total.
  - Unsettled day (null cumulative averages): returns `null` so the tooltip does not render.
  - Negative net average: formats negative minor units cleanly alongside positive expense/income averages.
- **Verification:** Tooltip model tests pass and hovering any settled day on the dashboard shows all three averages with the active mode emphasized.

## Verification Contract

| Check | Command | Scope |
|---|---|---|
| Unit tests | `bun test components/dashboard/daily-average-strip.test.ts` | Pure series, line-prop, and tooltip-model helpers (U1, U2) |
| Lint & Fallow audit | `bun run lint` | ESLint + `bunx fallow audit` across touched files |
| Typecheck | `bunx tsc --noEmit` | TypeScript compilation across the Next.js app |

## Definition of Done

- All requirements R1–R5 are satisfied in `components/dashboard/daily-average-strip.tsx` with no unintended changes to `FlowModeTabs` or `BreakdownPanels`.
- Unit tests in `components/dashboard/daily-average-strip.test.ts` cover U1 and U2 scenarios and pass.
- `bun run lint` and `bunx tsc --noEmit` pass with zero new errors or Fallow `fail` findings.
- Any experimental or abandoned code from implementation is removed before finishing.
