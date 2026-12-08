# Fix Large Function Files from Fallow Health Report — Design

This document defines the plan to split all 8 frontend source files exceeding 500 lines into cohesive flat sibling modules (targeting ~250–350 lines each), shrink the `high`-severity functions inside those 8 files, prune `fallow-baselines/health.json`, and add a 500-line `health.maxFileLines` guard in `.fallowrc.json` so no new 500+ line monoliths can regress.

## Terms

None.

## Why

Decide which large files and remaining high/moderate function-size findings from Fallow health to split into smaller cohesive modules, how to organize the split files, and how to update health baselines.

## Locked decisions

### Q1: File-size scope for splitting

**Decision:** **A — Split all 8 files over 500 lines into cohesive sibling modules under ~250–350 lines each.**

| Option | ux | correct | risk | cost |
| --- | --- | --- | --- | --- |
| **A: Split all files over 500 lines (8 files) into cohesive sibling modules under ~250–350 lines each** | **-** | **good** | **good** | **good** |
| B: Split all files over 400 lines (14 app files, excluding `components/ui/chart.tsx`) | - | good | mixed | good |
| C: Top 4 mega-files only | - | mixed | good | good |

Best on every axis; it costs nothing here.
- **Why B lost:** Higher churn across 14 files for diminishing readability returns on 400–500 line files.
- **Why C lost:** Leaves four 500+ line dialogs/tabs (`manual-merge-dialog.tsx`, `reconcile-account-dialog.tsx`, `llm-settings-tab.tsx`, `dashboard-view.tsx`) untouched.

### Q2: Shrinking `high`-severity functions inside split files

**Decision:** **A — Split files into cohesive modules AND shrink `high`-severity functions inside those split files (leave other files baselined).**

| Option | ux | correct | risk | cost |
| --- | --- | --- | --- | --- |
| **A: Split files into cohesive modules AND shrink `high`-severity functions inside those split files** | **-** | **good** | **good** | **good** |
| B: Split files into cohesive modules only (pure file-boundary extraction) | - | mixed | good | good |
| C: Full sweep of all 99 `high`-severity findings across the entire repo | - | good | poor | mixed |

Best on every axis; it costs nothing here.
- **Why B lost:** Pure file-boundary moves leave 130–199 line functions inside those files flagged as `high` severity by Fallow health.
- **Why C lost:** Sweeping all 99 `high`-severity findings across 74 files carries high regression risk (`risk: poor`).

### Q3: Extracted file layout

**Decision:** **A — Flat sibling files in the existing feature folder (keeping the original file as the public entry point).**

| Option | ux | correct | risk | cost |
| --- | --- | --- | --- | --- |
| **A: Flat sibling files in the existing feature folder, keeping the original file as the public entry point** | **-** | **good** | **good** | **good** |
| B: Create a dedicated subfolder per split module (`<name>/index.tsx` + child files) | - | mixed | mixed | good |

Best on every axis; it costs nothing here.
- **Why B lost:** Breaks the repo's flat-sibling convention (`transaction-list.tsx`, `transaction-list-filters.tsx`, `transaction-list-bulk-bar.tsx`) and introduces barrel-file churn.

## Routine choices

- **Q4 (Baselines & file-size guard):** Prune `fallow-baselines/health.json` after splitting the 8 files and configure a 500-line `health.maxFileLines` limit in `.fallowrc.json` so no new 500+ line files can slip in.

## Verified facts

- Current Fallow health (`v3.54.0`) after clearing all 67 critical hotspots: 0 critical, 99 high, 120 moderate findings, average maintainability **90.8**.
- The **8 files over 500 lines** to split:
  1. `components/transactions/transactions-view.tsx` (976 lines)
  2. `components/transactions/transaction-inspector-form.tsx` (725 lines)
  3. `components/accounts/accounts-view.tsx` (693 lines)
  4. `lib/transaction-draft.ts` (660 lines)
  5. `components/transactions/manual-merge-dialog.tsx` (559 lines)
  6. `components/accounts/reconcile-account-dialog.tsx` (545 lines)
  7. `components/settings/llm-settings-tab.tsx` (528 lines)
  8. `components/dashboard/dashboard-view.tsx` (519 lines)

## Risks

- **Circular imports between sibling files:** Splitting a large view into hooks + sub-components can accidentally create a cycle if both sides import types from each other. Mitigated by keeping shared types in a leaf types/helpers module and running `fallow architecture` after every split.
- **Unused exports on extracted sibling modules:** Every symbol exported from a newly created sibling file must be consumed by the entry file (or kept un-exported) so `fallow dead-code` stays at 0.

## Deferred

- Files between 400 and 500 lines (7 files) and `high`-severity functions outside the 8 split files remain baselined in `fallow-baselines/health.json`.

## Open threads

None.
