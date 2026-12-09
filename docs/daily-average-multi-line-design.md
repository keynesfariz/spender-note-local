# Multi-line Daily Average Chart and Flow Toggle

Update `DailyAverageStrip` on the dashboard so its trend chart always plots all three **Cumulative daily average** lines (`Net`, `Expenses`, and `Incomes`) together in an `h-44` chart instead of showing only the active tab's single line. The shared three-way `Net | Expenses | Incomes` **Flow toggle** in the dashboard toolbar keeps its existing labels and continues to filter `BreakdownPanels`, while in `DailyAverageStrip` it highlights the active line (`100%` opacity, `2.5px` stroke, painted on top) and dims the other two (`50%` opacity, `2px` stroke). All three lines render as solid strokes, the KPI header and hover tooltip both follow `Net`, `Expenses`, `Incomes` order, and the hover tooltip displays all three cumulative averages (bolding the active mode) alongside the active mode's day-over-day delta and day total.

## Terms

- **Cumulative daily average** — For day N of a spending cycle, the running total spent (or earned, or net) from day 1 through day N divided by N, rounded half away from zero in integer minor units. *Avoid:* rolling average, moving average.
- **Flow toggle** — The shared three-way `Net | Expenses | Incomes` segmented control (`FlowModeTabs`) in the dashboard toolbar that filters `BreakdownPanels` and sets the highlighted focus in `DailyAverageStrip`. *Avoid:* chart filter, mode switcher.

## Why

The user wants to see all three Daily Average lines (`net`, `expenses`, `incomes`) together in the chart so they can compare their daily averages at a glance without switching tabs, while keeping the shared three-way flow toggle clear and intuitive.

## Locked decisions

### 1. How the shared flow toggle interacts with the 3-line Daily Average chart

**Decision:** **Keep 3 tabs; Daily Average always shows all 3 lines and only dims/highlights based on the active tab (Breakdowns still filters).**

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| Keep 3 tabs; first tab shows all 3 lines in Daily Average (and Net in Breakdowns), while Expenses and Incomes isolate their single line | good | good | good | good |
| **Keep 3 tabs; Daily Average always shows all 3 lines and only dims/highlights based on the active tab (Breakdowns still filters)** | mixed | good | good | good |
| Add a 4th tab (`All \| Net \| Expenses \| Incomes`) so Net can still be isolated on its own | mixed | good | good | good |
| Decouple Daily Average from the toolbar toggle (always shows all 3 lines; toolbar toggle only affects Breakdowns) | mixed | mixed | good | good |

**Why other options lost:**
- *First tab shows all 3 lines, Expenses/Incomes isolate a single line* was rejected because the user prefers seeing all three lines at all times rather than losing the other two lines when switching to `Expenses` or `Incomes`, and this avoids needing a hybrid label for the first tab.
- *Add a 4th tab (`All | Net | Expenses | Incomes`)* was rejected because it crowds the toolbar segmented control and introduces an extra state that `BreakdownPanels` does not need.
- *Decouple Daily Average from the toolbar toggle* was rejected because it breaks the shared-scope mental model between the toolbar toggle, `DailyAverageStrip`, and `BreakdownPanels`.

## Routine choices

- **Line styling:** Render all three lines (`Net`, `Expenses`, `Incomes`) as solid strokes in their existing semantic colors, relying on active-mode stroke weight/opacity emphasis and on-top SVG paint order rather than dashing `Net`.
- **First tab label & metric order:** Keep the first tab labeled `Net` (no rename to `All / Net` or `Overview`), and order both the KPI header and hover tooltip rows as `Net`, `Expenses`, `Incomes` to match the toolbar toggle.
- **Non-active line dimming & chart height:** On every tab (`Net`, `Expenses`, `Incomes`), render the active line at full opacity (`1.0`, `2.5px` stroke) on top and dim the two non-active lines (`0.5` opacity, `2px` stroke), matching the KPI header's active highlight (`opacity-100` vs `opacity-65`). Increase chart height from `h-37` to `h-44` for better legibility with three lines.
- **Hover tooltip:** Display all 3 cumulative averages for the hovered settled day in a compact list (`Net`, `Expenses`, `Incomes`, with the active mode bolded), followed by the active mode's day-over-day delta and that day's raw total.

## Verified facts

- `components/dashboard/daily-average-strip.tsx` already computes all three cumulative daily average series (`cumAvgExpenseMinor`, `cumAvgIncomeMinor`, `cumAvgNetMinor`) and their deltas in `buildDailyAverageSeries`, and already renders all three KPIs side by side with semantic color dots (`FLOW_SERIES_CONFIG`).
- `components/dashboard/dashboard-view-sections.tsx` renders `FlowModeTabs` in the dashboard toolbar with a tooltip stating: *"Applies to Daily average and Breakdowns. Cashflow charts below are not affected."*

## Risks

- **Visual clutter or overlap when lines share values:** Dimming inactive lines to `50%` opacity, bumping chart height to `h-44`, and painting the active line last mitigates overlap, though on zero-income days `Net` and `Expenses` share the same path. No isolation mode exists in this design; if needed later, clicking a KPI could toggle visibility.

## Deferred

None.

## Open threads

None.
