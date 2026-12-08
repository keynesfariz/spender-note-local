# Daily Average Spending in Current Cycle

## Summary

Add a dedicated Daily Average strip directly below `MonthlySummary` on the dashboard that shows both **Expenses/day** and **Net spending/day** for the selected **Spending cycle**. For the current **Spending cycle**, both averages are computed in the Go backend (`MonthlySpendingSummary`) using the app's configured timezone over all **Settled days** (day 1 through yesterday, excluding today's unsettled transactions), respecting active category and tag filters. On day 1 of the current cycle (0 settled days) and on future cycles, the strip displays an explicit empty state (`—` with an explanatory note such as "Available tomorrow"); on past cycles, it divides by the full day count of that month.

## Terms

- **Spending cycle**: The calendar month used for personal spending on the dashboard, from the first through the last day in the app's configured timezone. *Avoid: billing cycle, billing period.*
- **Settled day**: A calendar day in the app's configured timezone strictly before today (up until yesterday). *Avoid: closed day, completed day.*

## Why

As a user, I want to know how much average spending I do every day in the current cycle up until yesterday, assuming today is not yet settled.

## Locked decisions

### 1. Spending totals included in the daily average

**Decision:** Implement **both** **Expenses/day** (gross expenses through yesterday, ignoring income) and **Net spending/day** (expenses minus income through yesterday, matching the dashboard's hero metric).

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| Expenses only (gross spending through yesterday, ignoring income) | good | good | mixed | good |
| Net spending (expenses minus income through yesterday, matching the hero metric) | poor | mixed | mixed | good |
| **Both Expenses/day and Net spending/day (chosen)** | — | — | — | — |

- *Expenses only* alone was rejected because it omits the net pace that corresponds to the dashboard's hero **Net spending** figure when refunds or income offset spending.
- *Net spending* alone was rejected because a paycheck or large income early in the month makes net spending negative, which obscures gross daily spending pace. Showing both gives a clear gross burn rate alongside the net figure.

### 2. Day-1 behavior in the current Spending cycle

**Decision:** **Show an empty state (e.g., `—` with a note like "Available tomorrow")** when today is the 1st of the month and there are zero **Settled days** in the current **Spending cycle**.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **Show an empty state (e.g., `—` with a note like "Available tomorrow")** | good | good | good | good |
| Fall back to last month's daily average, labeled as previous cycle | mixed | mixed | mixed | good |
| Use today's spending divided by 1 as a temporary day-1 figure | mixed | poor | mixed | good |

- Best on every axis; it costs nothing here and stays honest to the "up until yesterday" rule without dividing by zero.
- *Fall back to last month's daily average* was rejected because it mixes two different cycles in the current-cycle view.
- *Use today's spending divided by 1* was rejected because it breaks the core invariant that today is unsettled.

### 3. Dashboard placement

**Decision:** **A dedicated Daily Average strip/card directly below `MonthlySummary`** showing both averages and the settled-day range together (e.g., `Dec 1–7 · 7 settled days`).

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| Inline inside `MonthlySummary` (Net/day under the hero amount, Expenses/day under Expenses) | mixed | good | mixed | good |
| **A dedicated Daily Average strip/card directly below `MonthlySummary` showing both averages and the settled-day range together** | good | good | good | good |
| Inside `DashboardCharts` (in the daily chart header, optionally with a horizontal average reference line) | mixed | good | good | good |

- Best on every axis; it gives both averages equal visual weight and one shared settled-day caption without cramping the 3-column totals grid on narrow viewports.
- *Inline inside `MonthlySummary`* was rejected because it splits the two averages across different regions of the card and crowds the 3-column Expenses / Income / Card payments grid on smaller screens.
- *Inside `DashboardCharts`* was rejected because it buries the summary pace below the fold on smaller screens.

### 4. Where the settled-day cutoff and averages are computed

**Decision:** **Backend API (`MonthlySpendingSummary` returns the settled day count and both daily averages)** computed in Go using the app's configured timezone.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **Backend API (`MonthlySpendingSummary` returns settled day count and both daily averages)** | good | good | good | good |
| Frontend (filter `summary.daily` up to yesterday in JS and divide) | good | mixed | mixed | good |

- Best on every axis; the Go backend is already the single source of truth for the app's configured timezone, filtering, and integer minor-unit arithmetic.
- *Frontend* was rejected because computing "yesterday" from the browser's local clock can drift from the app's configured timezone and duplicates rounding/cutoff logic.

## Routine choices

- **Past and future Spending cycles:** Past cycles divide by the total number of calendar days in that month (all days are settled); future cycles show the empty state (`—`) or hide the values.
- **Category and tag filters:** Daily averages always follow active category and tag filters from `SpendingFiltersBar`, matching `MonthlySummary` and `DashboardCharts`.
- **Daily spending chart:** Keep the daily averages in the dedicated Daily Average strip only; do not add a horizontal average reference line to `DashboardCharts` in this iteration.

## Verified facts

- `CONCEPTS.md` defines **Spending cycle** as the calendar month in the app's configured timezone and **Net spending** as expenses minus income within the selected cycle and active category/tag filters (excluding transfers and card payments).
- `components/dashboard/monthly-summary.tsx` renders **Net spending** as the hero figure on the left and a 3-column `dl` grid (`Expenses`, `Income`, `Card payments`) on the right, using `formatMinorCurrency`.
- `components/dashboard/dashboard-view.tsx` fetches `monthlySummaryQuery(selectedMonth, { category, tag })` and passes the result to `DashboardBody`, which renders `MonthlySummary`, `DashboardCharts`, and `BreakdownPanels`.
- `components/dashboard/dashboard-view-sections.tsx` provides `PeriodSelector` (allowing navigation to past and future months) and `SpendingFiltersBar` (category and tag filters).

## Risks

- **Negative Net spending/day early in a cycle:** Because both averages are shown, a paycheck or large income early in the month will produce a negative **Net spending/day**. Ensure the UI formats signed minor units cleanly and clearly labels **Expenses/day** vs **Net spending/day** so the sign is never confusing.
- **Timezone boundary at midnight:** The backend must determine "today" and "yesterday" strictly in the app's configured timezone (not UTC or server local time) so transactions near midnight are included or excluded accurately.
- **Foreign-currency transactions:** Consistent with `MonthlySummary`, foreign-currency transactions remain uncounted in the daily averages; the existing foreign-currency badge in `MonthlySummary` continues to surface this.

## Deferred

None.

## Open threads

None.
