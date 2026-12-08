# Daily Average Spending Trend Chart

Expand `DailyAverageStrip` directly below `MonthlySummary` into a compact KPI + trend chart card that plots the user's **Cumulative daily average** across all **Settled days** in the selected spending cycle. The series is derived in the frontend from `MonthlySpendingSummary.dailySeries` sliced to `settledDays`, spans the full calendar month on the X-axis (stopping at yesterday on the current cycle), and is controlled by a shared three-way `Net | Expenses | Incomes` toggle placed on the left side of the dashboard toolbar (with cycle, category, and tag filters moved to the right to align with the Transactions page) and synced with the Breakdowns section's toggle.

## Terms

- **Settled days** — Days in the selected spending cycle up through yesterday (or all days for a past cycle), excluding today's unsettled transactions. *Avoid:* completed days, past days.
- **Cumulative daily average** — For day N of a spending cycle, the running total spent from day 1 through day N divided by N (integer minor units truncated toward zero). *Avoid:* rolling average, moving average.

## Why

In the daily average spending implementation, the user wants to include charts that show how their average daily spending changes each day over the cycle, rather than seeing only a single static number.

## Locked decisions

### 1. Calculation of each day's average spending

**Decision:** **Cumulative cycle-to-date average (day N = total spent days 1..N divided by N)**

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| **Cumulative cycle-to-date average (day N = total spent days 1..N divided by N)** | good | good | good | good |
| Rolling 7-day moving average (day N = average of the trailing 7 days) | mixed | mixed | mixed | good |
| Both, with a toggle between cumulative cycle-to-date and 7-day rolling | mixed | good | mixed | good |

**Why alternatives were rejected:**
- *Rolling 7-day moving average* was rejected because its final point does not match the headline cycle-to-date average in `DailyAverageStrip`, and days 1–6 of a cycle require cross-month boundary handling.
- *Both with a toggle* was rejected because introducing a second average definition adds UI complexity without solving the primary need of explaining how the cycle-to-date average evolved.
- The chosen option is best or tied on every axis.

### 2. Dashboard placement of the daily average chart

**Decision:** **Inside the `DailyAverageStrip` card itself, expanding it into a compact KPI + trend chart card**

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| **Inside the DailyAverageStrip card itself, expanding it into a compact KPI + trend chart card** | good | good | good | good |
| Overlaid as a line on the existing daily spending bar chart in DashboardCharts | mixed | mixed | mixed | good |
| As a separate chart card inside DashboardCharts below the daily spending bar chart | mixed | good | good | good |

**Why alternatives were rejected:**
- *Overlaid on the existing daily spending bar chart* was rejected because `DashboardCharts` already plots Expenses and Income bars side-by-side, and overlaying a cumulative average line clutters the chart and mixes scales.
- *Separate chart card in `DashboardCharts`* was rejected because it separates the trend curve from the headline KPIs in `DailyAverageStrip`.
- The chosen option is best or tied on every axis.

### 3. Series plotted on the chart

**Decision:** **Expenses / day by default, with a toggle to switch to Net spending / day or Incomes / day** (refined in Routine Choices to use the shared `Net | Expenses | Incomes` three-way toggle)

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| Both Expenses / day and Net spending / day lines together on the same chart | mixed | good | mixed | good |
| **Expenses / day by default, with a pill toggle to switch to Net spending / day (or show both)** | good | good | good | good |
| Expenses / day line only (keep Net spending / day as a KPI number only) | mixed | good | good | good |

**Why alternatives were rejected:**
- *Both lines on the same chart* was rejected because a large paycheck early in the cycle makes Net spending negative and compresses the positive Expenses / day curve on a shared Y-axis.
- *Expenses / day only* was rejected because users cannot inspect the Net spending / day (or Incomes / day) trajectory over time.
- The trade-off is one small mode control in exchange for a clean, uncompressed Y-axis.

### 4. Where the daily average series is computed

**Decision:** **Compute in the frontend from `dailySeries` sliced to `settledDays` using `Math.trunc(cumTotal / dayIndex)`**

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| **Compute in the frontend from `dailySeries` sliced to `settledDays` using `Math.trunc(cumTotal / dayIndex)`** | good | good | good | good |
| Compute in the Go backend and add a `dailyAvgSeries` field to `MonthlySpendingSummary` | good | good | mixed | mixed |

**Why alternatives were rejected:**
- *Go backend `dailyAvgSeries` field* was rejected because `MonthlySpendingSummary.dailySeries` is already timezone-bucketed and filtered by category/tag in Go; adding a new API field would duplicate data, increase payload size, and require Go struct + `cmd/gen-ts-types` codegen updates.
- The chosen option is best or tied on every axis and matches Go's `total / int64(settledDays)` integer truncation toward zero identically.

### 5. X-axis span during the current cycle

**Decision:** **Full month (1..30/31), with the line stopping at yesterday (`settledDays`) and remaining days empty**

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| **Full month (1..30/31), with the line stopping at yesterday and remaining days empty** | good | good | good | good |
| Settled days only (1..yesterday), zooming the X-axis to days that have data | mixed | good | good | good |

**Why alternatives were rejected:**
- *Settled days only* was rejected because stretching days 1–3 across the full card width loses visual alignment with the daily spending bar chart directly below it and hides how far through the month the user is.
- The trade-off is that on very early days of a cycle (days 2–4) the line occupies only the left side of the chart, which is preferable to a misleadingly stretched axis.

### 6. Scope of the top-level `Net | Expenses | Incomes` toggle

**Decision:** **Control both `DailyAverageStrip` (chart + KPIs) and `BreakdownPanels` (`Net` maps to `Combined`), with an info tooltip stating that `DashboardCharts` is not affected, and keep two synced controls (one in the top toolbar and one inside `BreakdownPanels`) sharing the same state**

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| **Control both `DailyAverageStrip` (chart + KPIs) and `BreakdownPanels` (with `Net` mapping to `Combined`), plus info tooltip and synced Breakdowns control** | good | good | good | good |
| Control `DailyAverageStrip`, `DashboardCharts`, and `BreakdownPanels` together across the whole dashboard | mixed | mixed | mixed | good |
| Control `DailyAverageStrip` only, keeping `BreakdownPanels`'s local toggle separate | poor | good | good | good |

**Why alternatives were rejected:**
- *Controlling `DashboardCharts` too* was rejected because `DashboardCharts` is designed to show Expenses, Income, and Net side-by-side for full context, and filtering it would add invasive chart state and remove side-by-side comparison.
- *Controlling `DailyAverageStrip` only* was rejected because having two unlinked three-way toggles (`Net | Expenses | Incomes` and `Combined | Expenses | Incomes`) on the same page creates confusion.
- Keeping a synced control inside `BreakdownPanels` addresses the scroll-distance trade-off so users scrolled down to Breakdowns do not have to scroll back to the top toolbar, while the info tooltip makes the boundary with `DashboardCharts` explicit.

## Routine choices

- **Empty / single-day states:** Hide the chart area when `settledDays === 0` (keeping the compact strip with `—` and `No settled days yet`); when `settledDays === 1`, render a single data point dot on the chart.
- **Tooltip contents:** Hovering day N shows the cumulative average for that day, the day-over-day delta vs day N−1 (e.g., `+$3.10/day`), and that day's individual spend/income/net amount.
- **Toolbar layout & three-way toggle:** Use a three-way `Net | Expenses | Incomes` toggle positioned on the left side of the dashboard toolbar, right above the Net spending card (`MonthlySummary`), and move the current cycle picker, category filter, and tag filter to the right side so they align with the date/filter controls on the Transactions page.
- **Default visibility:** The chart inside `DailyAverageStrip` is always visible at a compact height (~140–160px) whenever `settledDays >= 1` (not collapsible).
- **KPI header in `DailyAverageStrip`:** Display all three KPIs (`Expenses / day`, `Incomes / day`, `Net spending / day`) in the strip header, highlighting the active mode while the chart plots the selected mode.

## Verified facts

- `DailyAverageStrip` lives at `components/dashboard/daily-average-strip.tsx` and is mounted between `MonthlySummary` and `DashboardCharts` in `components/dashboard/dashboard-view-sections.tsx`.
- `DashboardCharts` (`components/dashboard/dashboard-charts.tsx`) uses Recharts (`BarChart`, `ComposedChart`, `Line`) with `ChartContainer`, `ChartTooltip`, and `ChartTooltipContent` from `components/ui/chart.tsx`, and formats X-axis day ticks as day-of-month numbers (`1..31`).
- `MonthlySpendingSummary` (`internal/domain/transactions.go` / `lib/api/types.generated.ts`) already returns `dailySeries: DailySpendingPoint[]` (one entry per calendar day of the selected month with `date`, `expense_minor`, `income_minor`, `net_minor`), `settledDays`, `dailyAvgExpenseMinor`, and `dailyAvgNetMinor`.
- `BreakdownPanels` (`components/dashboard/breakdown-panels.tsx`) already has a three-way toggle (`Combined`, `Expenses`, `Incomes`) whose state can be lifted to the dashboard view and shared with the top toolbar and `DailyAverageStrip`.

## Risks

- **Rounding drift between frontend and backend:** If the frontend uses `Math.round` instead of `Math.trunc` for the cumulative average, the final plotted point could differ by 1 minor unit from `summary.dailyAvgExpenseMinor` / `summary.dailyAvgNetMinor`. Unit tests must assert that the last settled point equals the backend's `dailyAvgExpenseMinor` and `dailyAvgNetMinor` (including negative net values).
- **Toolbar wrapping on narrow viewports:** Moving the `Net | Expenses | Incomes` toggle to the left and cycle/category/tag filters to the right of the dashboard toolbar must wrap cleanly on mobile widths without crowding or horizontal overflow.

## Deferred

None.

## Open threads

None.
