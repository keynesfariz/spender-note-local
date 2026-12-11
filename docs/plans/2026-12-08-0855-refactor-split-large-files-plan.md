---
title: Split Large Function Files - Plan
type: refactor
date: 2026-12-08
artifact_contract: ce-unified-plan/v1
product_contract_source: legacy-requirements
execution: code
---

# Split Large Function Files - Plan

## Goal Capsule

- **Objective:** Break all 8 frontend monolith files (>500 lines) into cohesive ~250–350 line modules with zero `high`-severity functions inside them, and enforce a permanent 500-line file-size guard in `.fallowrc.json`.
- **Means:** Flat sibling module extraction per feature folder plus targeted `high`-severity function decomposition and `health.maxFileLines: 500` enforcement (KTD1, KTD2, KTD3).
- **Authority:** this plan's Product Contract (incorporating the origin design doc, removed in slimming sweep; see git history) is the origin Product Contract; this plan governs implementation sequencing and verification.
- **Execution profile:** 5 small, feature-folder-scoped commits on `refactor/fallow-codebase-improvement` with full verification after each unit.
- **Stop conditions:** Stop if splitting a file introduces a circular dependency that cannot be resolved by extracting a leaf types/helpers module, or if `bun run build` / `bun run lint` fails on React Compiler rules.

---

## Product Contract

### Summary

Split all 8 frontend source files currently exceeding 500 lines (`transactions-view.tsx`, `transaction-inspector-form.tsx`, `accounts-view.tsx`, `lib/transaction-draft.ts`, `manual-merge-dialog.tsx`, `reconcile-account-dialog.tsx`, `llm-settings-tab.tsx`, `dashboard-view.tsx`) into cohesive flat sibling modules (~250–350 lines each), shrink all `high`-severity functions inside those 8 files, prune `fallow-baselines/health.json`, and configure `health.maxFileLines: 500` in `.fallowrc.json`.

### Problem Frame

After clearing all 67 critical complexity hotspots, extracting sub-components and helpers in-place left 8 files between 519 and 976 lines long, with `high`-severity functions (up to 199 lines) still concentrated inside them. Splitting these 8 monoliths into focused sibling modules improves navigability and lets Fallow enforce a 500-line ceiling going forward.

### Key Decisions

- **Split all 8 files over 500 lines** — targets every monolith in the repo while keeping scope bounded (origin design interview, Q1; doc removed in slimming sweep, see git history). Governs R1.
- **Shrink `high`-severity functions inside the 8 split files** — improves both file size and Fallow health scores in one pass without sweeping all 74 files (origin design interview, Q2; doc removed in slimming sweep, see git history). Governs R2.
- **Use flat sibling files in existing feature folders** — preserves public entry points and matches the repo's existing naming convention (origin design interview, Q3; doc removed in slimming sweep, see git history). Governs R3.
- **Prune `fallow-baselines/health.json` and enforce `health.maxFileLines: 500`** — prevents new 500+ line files from slipping in (origin design interview, Q4; doc removed in slimming sweep, see git history). Governs R4.

### Requirements

- R1. All 8 files over 500 lines (`components/transactions/transactions-view.tsx`, `components/transactions/transaction-inspector-form.tsx`, `components/accounts/accounts-view.tsx`, `lib/transaction-draft.ts`, `components/transactions/manual-merge-dialog.tsx`, `components/accounts/reconcile-account-dialog.tsx`, `components/settings/llm-settings-tab.tsx`, `components/dashboard/dashboard-view.tsx`) and every newly created sibling file are under 500 lines (targeting ~250–350 lines).
- R2. Every `high`-severity health finding inside those 8 files and their newly extracted sibling modules is resolved.
- R3. Extracted modules live as flat sibling files in the same feature folder, keeping the original file as the public entry point with no circular imports and no unused exports.
- R4. `.fallowrc.json` sets `health.maxFileLines: 500`, `fallow-baselines/health.json` is pruned, and `fallow --fail-on-issues` exits `0`.

### Success Criteria

- Zero files in the repository exceed 500 lines (`health.maxFileLines: 500` passes with 0 violations).
- Zero `critical` and zero `high` findings in the 8 split areas (`fallow health --no-baseline`).
- Zero circular dependencies, zero boundary violations, zero clone groups, and zero new unused exports.
- `bun run lint`, `bun run typecheck`, `bun test`, `bun run build`, and `fallow --fail-on-issues` all pass.

### Scope Boundaries

- **Deferred for later:** The 7 files between 400 and 500 lines and `high`-severity functions outside the 8 split areas remain baselined in `fallow-baselines/health.json`.
- **Out of scope:** Backend Go code, visual redesigns, and behavioral feature changes.

### Sources

- Origin design document: removed in slimming sweep; pre-removal version in git history.
- Fallow configuration: `.fallowrc.json`

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Leaf-first flat sibling decomposition** (session-settled: user-approved — chosen over nested subfolders: preserves existing import paths and matches repo convention). Place shared types and pure helpers in a leaf sibling file (e.g. `*-helpers.ts`), custom hooks in `*-hooks.ts`, and sub-components in `*-sections.tsx` or `*-dialogs.tsx`, so the entry file imports downward with zero circular edges. Governs R1, R3.
- KTD2. **Decompose `high`-severity JSX and reducer/parser functions inside split files** (session-settled: user-approved — chosen over file-move-only or repo-wide 99-function sweep: maximizes health gain per touched file). Break 80–199 line components and helpers inside the 8 target files into cohesive sub-components/helpers without introducing redundant manual `useMemo` wrappers that trip React Compiler. Governs R2.
- KTD3. **Enforce `health.maxFileLines: 500` in `.fallowrc.json`** (session-settled: user-approved — chosen over leaving file-size unguarded: locks in the 500-line ceiling). Governs R4.

### Sequencing

1. **Parallel feature-folder splits (U1–U4):** All 4 split units touch disjoint folders (`lib/`, `components/transactions/`, `components/accounts/`, `components/settings/` + `components/dashboard/`) and can execute in parallel.
2. **Guard & baseline prune (U5):** Add `health.maxFileLines: 500` to `.fallowrc.json`, re-save/prune `fallow-baselines/health.json`, and run the full verification suite.

---

## Implementation Units

### U1. Split `lib/transaction-draft.ts` (660 lines)

- **Goal:** Split `lib/transaction-draft.ts` into flat sibling modules under `lib/` (each <350 lines) and resolve its 5 `high`-severity functions while keeping `lib/transaction-draft.ts` as the public entry point.
- **Requirements:** R1, R2, R3
- **Files:** `lib/transaction-draft.ts`, new flat siblings (e.g. `lib/transaction-draft-magic.ts`, `lib/transaction-draft-combine.ts`), `lib/transaction-draft.test.ts`.
- **Approach:** Move cohesive magic-enrichment and combine-draft logic into flat sibling modules and re-export any public symbols needed by callers from `lib/transaction-draft.ts` (KTD1, KTD2).
- **Test Scenarios:** `bun test` passes all tests in `lib/transaction-draft.test.ts`; all resulting files <500 lines; 0 `high`/`critical` health findings in `lib/transaction-draft*.ts`.
- **Verification:** `bun test`, `bun run typecheck`, `bun run lint`, `./node_modules/.bin/fallow architecture --format json --quiet`.

### U2. Split 3 large files in `components/transactions/`

- **Goal:** Split `transactions-view.tsx` (976), `transaction-inspector-form.tsx` (725), and `manual-merge-dialog.tsx` (559) into flat sibling modules (<350 lines each) and resolve their `high`-severity functions.
- **Requirements:** R1, R2, R3
- **Files:** `components/transactions/transactions-view.tsx`, `components/transactions/transaction-inspector-form.tsx`, `components/transactions/manual-merge-dialog.tsx`, plus new flat sibling files under `components/transactions/`.
- **Approach:** Extract hooks, pure helpers, and cohesive sub-components into flat sibling files (e.g. `transactions-view-hooks.ts`, `transactions-view-sections.tsx`, `transaction-inspector-sections.tsx`, `manual-merge-helpers.ts`) with downward-only imports (KTD1, KTD2).
- **Test Scenarios:** All files under `components/transactions/` are <500 lines; 0 `high`/`critical` health findings in the split files; 0 circular imports or dupes; `bun run lint` and `bun run typecheck` pass.
- **Verification:** `bun run lint`, `bun run typecheck`, `./node_modules/.bin/fallow architecture --format json --quiet`, `./node_modules/.bin/fallow dupes --format json --quiet`.

### U3. Split 2 large files in `components/accounts/`

- **Goal:** Split `accounts-view.tsx` (693) and `reconcile-account-dialog.tsx` (545) into flat sibling modules (<350 lines each) and resolve their `high`-severity functions.
- **Requirements:** R1, R2, R3
- **Files:** `components/accounts/accounts-view.tsx`, `components/accounts/reconcile-account-dialog.tsx`, plus new flat sibling files under `components/accounts/`.
- **Approach:** Extract `accounts-view` hooks/dialogs/sections and `reconcile-account-dialog` helpers/fields into flat sibling modules with downward-only imports (KTD1, KTD2).
- **Test Scenarios:** All files under `components/accounts/` are <500 lines; 0 `high`/`critical` health findings in the split files; 0 circular imports or dupes; `bun run lint` and `bun run typecheck` pass.
- **Verification:** `bun run lint`, `bun run typecheck`, `./node_modules/.bin/fallow architecture --format json --quiet`, `./node_modules/.bin/fallow dupes --format json --quiet`.

### U4. Split `llm-settings-tab.tsx` (528) and `dashboard-view.tsx` (519)

- **Goal:** Split `components/settings/llm-settings-tab.tsx` and `components/dashboard/dashboard-view.tsx` into flat sibling modules (<350 lines each) and resolve their `high`-severity functions.
- **Requirements:** R1, R2, R3
- **Files:** `components/settings/llm-settings-tab.tsx`, `components/dashboard/dashboard-view.tsx`, plus new flat sibling files under `components/settings/` and `components/dashboard/`.
- **Approach:** Extract `llm-settings-helpers.ts` / `llm-settings-sections.tsx` and `dashboard-view-sections.tsx` / `dashboard-view-helpers.ts` with downward-only imports (KTD1, KTD2).
- **Test Scenarios:** All files under `components/settings/` and `components/dashboard/` are <500 lines; 0 `high`/`critical` health findings in the split files; `bun run lint` and `bun run typecheck` pass.
- **Verification:** `bun run lint`, `bun run typecheck`, `./node_modules/.bin/fallow architecture --format json --quiet`, `./node_modules/.bin/fallow dupes --format json --quiet`.

### U5. Enforce `health.maxFileLines: 500` and prune `health.json` baseline

- **Goal:** Add `health.maxFileLines: 500` to `.fallowrc.json`, prune `fallow-baselines/health.json`, and run the full verification suite.
- **Requirements:** R4
- **Files:** `.fallowrc.json`, `fallow-baselines/health.json`.
- **Approach:** Add `"health": { "maxFileLines": 500 }` to `.fallowrc.json` (KTD3), re-save `fallow-baselines/health.json`, and run all verification gates.
- **Test Scenarios:** `fallow --fail-on-issues`, `fallow architecture`, `fallow dupes`, `bun run lint`, `bun run typecheck`, `bun test`, and `bun run build` all pass with 0 errors.
- **Verification:** `./node_modules/.bin/fallow --fail-on-issues --format json --quiet`, `bun run lint`, `bun run typecheck`, `bun test`, `bun run build`.

---

## Verification Contract

| Command | Applies to | Pass condition |
| --- | --- | --- |
| `bun run lint` | Every unit | Exit `0`, zero ESLint errors |
| `bun run typecheck` | Every unit | Exit `0`, zero TypeScript diagnostics |
| `bun test` | U1, U5 | Exit `0`, all unit tests pass |
| `bun run build` | U5 | Exit `0`, clean Next.js production build |
| `./node_modules/.bin/fallow architecture --format json --quiet` | Every unit | `0` boundary violations, `0` circular dependencies |
| `./node_modules/.bin/fallow dupes --format json --quiet` | Every unit | `0` clone groups |
| `./node_modules/.bin/fallow --fail-on-issues --format json --quiet` | U5 | Exit `0` with `health.maxFileLines: 500` |

---

## Definition of Done

- All 5 units (U1–U5) are committed in small, verified commits matching their unit boundaries.
- Zero files exceed 500 lines, and zero `critical` or `high` findings remain inside the 8 split areas.
- `health.maxFileLines: 500` is active in `.fallowrc.json`, `fallow-baselines/health.json` is pruned, and all Verification Contract commands pass.
