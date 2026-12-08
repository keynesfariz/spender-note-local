# Fallow Complexity, Large Functions, and Hotspots Refactoring Design

This design defines the scope, sequencing, module-organization rules, verification safety net, and baseline-ratcheting workflow for addressing cyclomatic/cognitive complexity, large-function (>60 LOC), and hotspot findings surfaced by `bunx fallow health` in `spender-note-local`. The pass targets all critical and high-severity complexity findings (excluding vendored `components/ui/**` primitives) plus oversized logic functions (>60 LOC in `lib/` and `hooks/`) and monolithic React components (≥150 LOC), executed bottom-up by architectural zone (`lib/` → `hooks/` → `components/`) with direct caller import updates, `bun test` characterization tests for pure logic, and per-wave baseline ratcheting.

## Terms

- **Hotspot**: A file with both high complexity density and high git churn/fan-in as scored by `bunx fallow health --hotspots`. *Avoid*: calling any large file a hotspot without churn or fan-in evidence.
- **Wave**: A self-contained, reviewable refactoring batch scoped to one architectural zone or hotspot group that ends with passing verification and a ratcheted `fallow-baselines/health.json`. *Avoid*: bundling unrelated zones into a single unratcheted PR.
- **Characterization test**: A `bun test` (`node:test`) unit test written before refactoring a pure `lib/` or `hooks/` module to lock in its current observable behavior. *Avoid*: calling typecheck or `next build` a test.

## Why

The user wants to run `bunx fallow` and systematically address cyclomatic complexity units, large functions, high-complexity functions, and hotspot findings across the codebase rather than letting them sit indefinitely in `fallow-baselines/health.json`.

## Locked decisions

### Q1: Refactoring pass scope

**Decision:** **All critical and high-severity complexity findings plus top large functions** (Option B).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| A: Top hotspots and worst offenders only (top 5–8 overlapping files) | good | mixed | good | good |
| **B: All critical and high-severity complexity findings plus top large functions** | **mixed** | **good** | **mixed** | **mixed** |
| C: Burn down the entire baseline toward zero across all 220 findings and 103 large functions | poor | good | poor | poor |

- **Why A lost:** Leaves too many high-severity complexity findings in the baseline outside the top 5–8 files.
- **Why C lost:** Burning down all 220 findings (including 143+ moderate ones) and all 103 large functions in one effort creates excessive churn and review risk for diminishing returns.

### Q2: Verification safety net before and after refactoring

**Decision:** **Characterization tests via `bun test` for pure logic (`lib/`, `hooks/`), typecheck + build for UI components** (Option A).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A: Characterization tests via `bun test` for pure logic (`lib/`, `hooks/`), typecheck + build for UI components** | **good** | **good** | **mixed** | **good** |
| B: Add both unit tests and React component tests for every refactored file | mixed | good | good | poor |
| C: Typecheck (`tsc --noEmit`), ESLint, and `next build` only — no new tests in this pass | good | mixed | poor | good |

- **Why B lost:** Introducing a DOM/React component testing harness adds significant setup and maintenance cost across dozens of UI files.
- **Why C lost:** High-fan-in logic modules like `lib/format.ts` (37 dependents) and `lib/api/transactions.ts` (23 dependents) carry unacceptable behavioral regression risk without unit tests.

### Q4: Handling `components/ui/**` (shadcn/ui) complexity findings

**Decision:** **Exclude `components/ui/**` from complexity checks in `.fallowrc.json`** (Option A).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A: Exclude `components/ui/**` from complexity checks in `.fallowrc.json`** | **good** | **mixed** | **good** | **good** |
| B: Refactor `components/ui/**` alongside app code under the same complexity rules | mixed | good | mixed | poor |
| C: Leave `components/ui/**` in the baseline without changing `.fallowrc.json` | good | mixed | good | good |

- **Why B lost:** Refactoring generated shadcn/ui primitives (such as `components/ui/chart.tsx`, which has 3 high and 5 moderate findings) diverges from upstream templates and adds maintenance cost.
- **Why C lost:** Leaves vendored UI noise in `fallow-baselines/health.json` instead of matching the existing `.fallowrc.json` override pattern for `components/ui/**`.

### Q5: Sequencing the 51 files into refactoring waves

**Decision:** **Bottom-up by architectural zone (`lib/` → `hooks/` → `components/` hotspots first)** (Option A).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| **A: Bottom-up by architectural zone (`lib/` → `hooks/` → `components/` hotspots first)** | **mixed** | **good** | **good** | **good** |
| B: Strict hotspot score order across all zones | good | mixed | mixed | mixed |
| C: Feature-area vertical slices (Settings, Sync, Transactions, Transfer, Import, Accounts) | good | good | mixed | mixed |

- **Why B lost:** Mixing `components/` and `lib/` in the same early waves causes churn when foundational `lib/` modules are split underneath components.
- **Why C lost:** Feature slices cross zone boundaries and risk repeated edits to shared `lib/` and `hooks/` dependencies across waves.

### Q7: Module organization and import paths for split files

**Decision:** **Split into new modules and update all caller imports directly** (Option B).

| Option | User experience | Technical correctness | Risk | Cost |
| --- | --- | --- | --- | --- |
| A: Preserve existing import paths via stable facades and co-located sibling files | good | mixed | good | good |
| **B: Split into new modules and update all caller imports directly** | **mixed** | **good** | **mixed** | **mixed** |

- **Why A lost:** Keeping thin re-export facades adds indirection and hides the true module dependency graph; updating callers directly produces a cleaner, flatter architecture.

## Routine choices

- **Q3 (Baseline updates):** Ratchet `fallow-baselines/health.json` down after each refactored batch so fixed findings cannot regress.
- **Q6 (Large-function threshold):** Extract all `lib/` and `hooks/` functions > 60 LOC, plus UI components ≥ 150 LOC, leaving readable 61–149 LOC JSX components intact unless they also have high/critical complexity.
- **Q8 (`package.json` test script):** Add `"test": "bun test"` to `package.json` to standardize test execution across waves.

## Verified facts

- **Fallow version & config:** `fallow` `^3.54.0` is installed in `package.json`. `.fallowrc.json` defines five architectural zones (`lib`, `stores`, `hooks`, `components`, `app`) with strict downward dependency rules, `health.maxFileLines: 500`, baselines at `fallow-baselines/dead-code.json` and `fallow-baselines/health.json`, and an existing override disabling `unused-exports` and `unused-types` for `components/ui/**` and `lib/api/types.generated.ts`.
- **Current `bunx fallow health` snapshot:**
  - 187 files analyzed, 1,716 functions analyzed, 220 functions above complexity threshold (all currently baselined in `fallow-baselines/health.json`, which holds 223 entries).
  - Baseline severity breakdown across 51 files with high-severity findings: 12 findings in `lib/`, 4 in `hooks/`, and 64 in `components/` (including `components/ui/chart.tsx` with 3 high + 5 moderate).
  - 103 functions over 60 LOC; largest include `GmailSendersTab` (335 LOC), `ConfiguredTransactionsView` (305 LOC), `TagMultiSelect` (283 LOC), `useTransactionInspector` (264 LOC), `AccountFormDialog` (223 LOC), `ImportJsonInput` (218 LOC), `TransactionList` (202 LOC), `ImportPreviewStep` (185 LOC), `ImportPromptStep` (184 LOC), and `useTransactionDraft` (178 LOC).
  - 91 hotspots; top hotspots are `lib/format.ts` (score 51.6, 10 commits, fan-in 37), `lib/api/transactions.ts` (score 48.1, 17 commits, fan-in 23), `components/settings/gmail-senders-tab.tsx` (score 43.4, 11 commits), `components/sync/sync-toast.tsx` (score 40.1, 8 commits), and `hooks/use-transaction-review.ts` (score 37.9, 9 commits, fan-in 4).
- **Test setup:** `package.json` currently has no `"test"` script; existing `*.test.ts` files use `node:test` + `node:assert/strict` and run via `bun test`.

## Risks

- **UI interaction regressions:** Because UI components rely on `tsc --noEmit`, ESLint, and `next build` rather than automated component tests (Q2), splitting monolithic components like `GmailSendersTab` (335 LOC) or `ConfiguredTransactionsView` (305 LOC) requires careful prop/state wiring and manual smoke testing.
- **Wide import diffs on high-fan-in splits:** Updating caller imports directly (Q7) when splitting `lib/format.ts` (37 dependents) or `lib/api/transactions.ts` (23 dependents) will touch many files in those waves; keep those splits focused and avoid mixing unrelated behavioral edits in the same commit.
- **Unmonitored custom code in `components/ui/**`:** Excluding `components/ui/**` from complexity checks (Q4) means any non-vendored business logic added there would bypass complexity gates; keep business logic out of `components/ui/**`.

## Deferred

None.

## Open threads

None.
