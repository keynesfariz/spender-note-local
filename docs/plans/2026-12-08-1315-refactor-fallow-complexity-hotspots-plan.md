---
title: Fallow Complexity, Large Functions, and Hotspots Refactoring - Plan
type: refactor
date: 2026-12-08
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Fallow Complexity, Large Functions, and Hotspots Refactoring - Plan

## Goal Capsule

- **Objective:** Developers can modify high-churn modules in `spender-note-local` without navigating monolithic functions or unguarded complexity, with zero critical or high-severity complexity findings remaining in app code.
- **Means:** Exclude vendored `components/ui/**` from Fallow complexity checks, refactor all critical/high complexity findings and oversized functions bottom-up by architectural zone (`lib/` → `hooks/` & `stores/` → `components/`), update caller imports directly, guard pure logic with `bun test` characterization tests, and ratchet `fallow-baselines/health.json` after each wave (KTD1–KTD5).
- **Authority:** Product Contract requirements (`R1`–`R7`) govern scope and outcomes; Planning Contract decisions (`KTD1`–`KTD5`) govern technical mechanism; `CONCEPTS.md` governs domain vocabulary; `.fallowrc.json` zone rules govern dependency direction.
- **Execution profile:** Single pull request composed of 6 dependency-ordered implementation units (`U1`–`U6`), each landing as an atomic wave with a ratcheted health baseline.
- **Stop conditions:** Stop and escalate if splitting a high-fan-in module exposes a circular dependency prohibited by `.fallowrc.json` or if characterization tests reveal an undocumented production bug whose fix would alter user-visible behavior.

---

## Product Contract

### Summary

This plan refactors all critical and high-severity Fallow complexity findings across app code, extracts oversized logic functions (>60 LOC in `lib/` and `hooks/`) and monolithic UI components (≥150 LOC), excludes vendored `components/ui/**` primitives from complexity checks, and standardizes `bun test` as the project's test script. Each architectural wave ratchets `fallow-baselines/health.json` down permanently so resolved findings cannot regress.

### Problem Frame

`bunx fallow health` currently reports 220 functions above complexity thresholds (all hidden inside `fallow-baselines/health.json`), 103 functions over 60 LOC (up to 335 LOC), and 91 hotspots led by `lib/format.ts` (37 dependents), `lib/api/transactions.ts` (23 dependents), and `components/settings/gmail-senders-tab.tsx`. Because `package.json` lacks a standard `test` script and high-complexity logic sits inside frequently changed files, routine feature work carries avoidable regression and comprehension risk.

### Requirements

**Scope & Fallow Configuration**
- R1. Exclude `components/ui/**` from Fallow complexity checks in `.fallowrc.json` so vendored shadcn/ui primitives do not pollute app-code health metrics.
- R2. Eliminate all critical and high-severity complexity findings across non-UI app code (`lib/`, `hooks/`, `stores/`, `components/`).
- R3. Extract all functions exceeding 60 LOC in `lib/` and `hooks/` (and the 160-LOC store in `stores/manual-import-store.ts`) and all React components at or above 150 LOC in `components/`.

**Verification & Baseline Hygiene**
- R4. Add a `"test": "bun test"` script to `package.json`.
- R5. Protect every refactored pure logic module in `lib/`, `hooks/`, and pure helper files (such as `components/transfer/transfer-draft.ts`) with `bun test` characterization tests before and after refactoring.
- R6. Verify all refactored UI components with TypeScript typechecking (`tsc --noEmit`), ESLint, and production build (`next build`) with zero behavioral regressions.
- R7. Ratchet `fallow-baselines/health.json` down after each completed wave so resolved findings cannot regress.

### Key Decisions

- **Target all critical/high complexity plus top large functions** (session-settled: user-directed — chosen over top 5–8 hotspots only or burning down the entire 220-finding baseline: eliminates all severe complexity and UI monoliths without low-value churn on moderate findings). Governs R2, R3.
- **Characterization tests for pure logic, typecheck + build for UI** (session-settled: user-approved — chosen over adding a React component test harness or skipping tests: protects high-fan-in logic without DOM test setup overhead). Governs R5, R6.
- **Exclude `components/ui/**` from complexity checks** (session-settled: user-approved — chosen over refactoring vendored shadcn/ui primitives or leaving them baselined: matches existing `.fallowrc.json` overrides and avoids upstream divergence). Governs R1.

### Success Criteria

- `bunx fallow health` passes with 0 critical and 0 high-severity complexity findings in app code.
- Zero functions >60 LOC remain in `lib/` or `hooks/`, and zero components ≥150 LOC remain in `components/` (excluding `components/ui/**`).
- `bun run test`, `bun run typecheck`, `bun run lint`, and `bun run build` all pass cleanly.
- `fallow-baselines/health.json` is ratcheted down to only the remaining out-of-scope moderate findings.

### Scope Boundaries

- **Out of scope:** Moderate-only complexity findings (`crap_moderate` / moderate cyclomatic/cognitive) in files with no high/critical findings, readable mid-sized React components (61–149 LOC) without high complexity, and adding a React DOM/component testing library.
- **Non-goals considered and not built:** Automated visual regression testing for UI splits (skipped to avoid browser-test harness overhead; manual smoke checks + strict TypeScript suffice unless a UI regression escapes).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Bottom-up wave ordering by architectural zone (`lib/` → `hooks/` & `stores/` → `components/`)** (session-settled: user-approved — chosen over strict global hotspot order or feature vertical slices: stabilizes high-fan-in `lib/` and `hooks/` foundations with tests before touching dependent components and respects `.fallowrc.json` zone boundaries).
- KTD2. **Direct caller import updates without re-export facades** (session-settled: user-directed — chosen over keeping original files as thin re-export facades: keeps the module dependency graph flat and transparent).
- KTD3. **Per-wave baseline ratcheting** (session-settled: user-approved — chosen over freezing `fallow-baselines/health.json` until the end or deleting it: locks in every wave's wins immediately).
- KTD4. **Co-located sibling modules for extracted helpers and subcomponents** — Place extracted helpers and subcomponents in sibling files within the same zone directory so `.fallowrc.json` zone rules (`lib` → `stores` → `hooks` → `components` → `app`) remain satisfied with zero circular imports.
- KTD5. **Standardize `node:test` + `node:assert/strict` under `bun test`** (session-settled: user-approved — chosen over introducing Vitest/Jest: matches existing `*.test.ts` files in the repo with zero new dependencies).

### High-Level Technical Design

```mermaid
flowchart TB
  U1["U1: .fallowrc.json UI override + package.json test script"]
  U2["U2: lib/ hotspots & large functions (7 files + bun test)"]
  U3["U3: hooks/ & stores/ targets (6 files + bun test)"]
  U4["U4: Settings & Sync UI hotspots (7 files)"]
  U5["U5: Transactions & Transfer UI hotspots (15 files)"]
  U6["U6: Import, Accounts, Tags & Dashboard UI (18 files)"]

  U1 --> U2
  U2 --> U3
  U3 --> U4
  U3 --> U5
  U3 --> U6
```

### Risks & Dependencies

- **Wide import diffs on high-fan-in splits (KTD2):** Splitting `lib/format.ts` (37 dependents) and `lib/api/transactions.ts` (23 dependents) with direct caller updates touches many files in U2. Keep U2 strictly behavior-preserving with no unrelated edits.
- **UI interaction regressions (R6):** Splitting monolithic components (`GmailSendersTab` 335 LOC, `ConfiguredTransactionsView` 305 LOC, `TagMultiSelect` 283 LOC) without DOM tests requires preserving exact prop signatures, state ownership, and callback wiring.
- **Zone boundary violations:** Extracted helpers from `components/` must stay in `components/` (or move down to `lib/` only if framework-free) so `bunx fallow architecture` stays green.

---

## Implementation Units

### U1. Configure Fallow UI override and `bun test` script

- **Goal:** Exclude `components/ui/**` from Fallow complexity checks, add the `"test": "bun test"` script, and establish the clean starting baseline.
- **Requirements:** R1, R4, R7.
- **Dependencies:** None.
- **Files:**
  - Modify: `.fallowrc.json`
  - Modify: `package.json`
  - Modify: `fallow-baselines/health.json`
- **Approach:**
  1. Extend the existing `components/ui/**` override in `.fallowrc.json` to disable complexity/health checks for vendored shadcn/ui primitives (per R1).
  2. Add `"test": "bun test"` to `package.json` scripts (per R4, KTD5).
  3. Regenerate `fallow-baselines/health.json` to remove `components/ui/**` entries (per R7, KTD3).
- **Execution note:** Pure config/tooling change; verify with `bun run test` and `bunx fallow health` smoke checks.
- **Patterns to follow:** Existing `overrides` block in `.fallowrc.json`.
- **Test scenarios:** Test expectation: none -- pure configuration and script addition with no runtime logic change.
- **Verification:** `bun run test` executes existing `*.test.ts` files cleanly; `bunx fallow health` reports zero findings for `components/ui/**`.

### U2. Refactor and test `lib/` hotspots and large functions

- **Goal:** Eliminate all 12 high-severity complexity findings and >60 LOC functions across the 7 in-scope `lib/` modules, updating all callers directly.
- **Requirements:** R2, R3, R5, R7.
- **Dependencies:** U1.
- **Files:**
  - Modify / Split: `lib/format.ts` (hotspot 51.6, fan-in 37, 4 high), `lib/transaction-ledger.ts` (hotspot 31.0, 1 high), `lib/manual-import.ts` (hotspot 21.6, 4 high), `lib/api/triage.ts` (hotspot 19.6, 1 high), `lib/account-form.ts` (hotspot 13.9, 1 high), `lib/api/client.ts` (1 high), `lib/transaction-merge.ts` (`getMergeEligibility`, 65 LOC)
  - Create: Co-located sibling modules in `lib/` and `lib/api/` as needed (per KTD2, KTD4)
  - Create / Modify: Characterization tests (`lib/format.test.ts`, `lib/transaction-ledger.test.ts`, `lib/manual-import.test.ts`, `lib/account-form.test.ts`, `lib/transaction-merge.test.ts`, `lib/api/client.test.ts`, `lib/api/triage.test.ts`)
  - Modify: Direct caller imports across `hooks/`, `stores/`, `components/`, `app/` (per KTD2)
  - Modify: `fallow-baselines/health.json`
- **Approach:**
  1. Write characterization tests for each target `lib/` module before splitting (per R5, KTD5).
  2. Decompose complex functions into cohesive, single-responsibility sibling modules under `lib/` and `lib/api/` (per KTD4).
  3. Update all caller imports directly (per KTD2) and verify zero circular dependencies.
  4. Ratchet `fallow-baselines/health.json` (per R7, KTD3).
- **Execution note:** Add characterization coverage before modifying each `lib/` module; these have the highest fan-in in the repo.
- **Patterns to follow:** Existing `node:test` + `node:assert/strict` tests (e.g., `components/dashboard/daily-average-strip.test.ts`).
- **Test scenarios:**
  - Currency, date, and number formatting in `lib/format.ts` across valid values, zero/negative amounts, missing/null inputs, and locale edge cases.
  - Ledger filtering, sorting, and balance calculations in `lib/transaction-ledger.ts` with empty lists, transfers, and settled-day boundaries.
  - Manual import parsing and validation in `lib/manual-import.ts` for valid JSON payloads, malformed entries, and missing required fields.
  - Merge eligibility rules in `lib/transaction-merge.ts` for matching vs mismatched currencies/accounts and unassigned transactions.
  - Account form normalization/validation in `lib/account-form.ts` and API error/response handling in `lib/api/client.ts` and `lib/api/triage.ts`.
- **Verification:** `bun run test`, `bun run typecheck`, `bun run lint`, `bunx fallow architecture`, and `bunx fallow health` pass with 0 high/critical findings and 0 functions >60 LOC in `lib/`.

### U3. Refactor and test `hooks/` and `stores/` targets

- **Goal:** Eliminate all 4 high-severity complexity findings and all >60 LOC functions across the 5 `hooks/` files and `stores/manual-import-store.ts`.
- **Requirements:** R2, R3, R5, R7.
- **Dependencies:** U2.
- **Files:**
  - Modify / Split: `hooks/use-transaction-review.ts` (hotspot 37.9, 134 LOC, 1 high), `hooks/use-transaction-inspector.ts` (264 LOC), `hooks/use-transaction-draft.ts` (178 LOC + `runMagicEnrich` 63 LOC, 1 high), `hooks/use-triage-verdict.ts` (70 LOC, 1 high), `hooks/use-ledger-freshness-polling.ts` (1 high), `stores/manual-import-store.ts` (160 LOC)
  - Create: Extracted pure state/reducer/helper modules in `hooks/` and `stores/` plus `*.test.ts` characterization tests
  - Modify: Direct caller imports in `components/` and `app/` (per KTD2)
  - Modify: `fallow-baselines/health.json`
- **Approach:**
  1. Extract pure state transitions, payload builders, and polling/enrichment helpers out of each hook/store into testable pure functions.
  2. Add `bun test` characterization tests for the extracted pure logic before refactoring the hook/store bodies (per R5).
  3. Decompose the hook/store bodies below 60 LOC and below complexity thresholds, updating callers directly (per KTD2).
  4. Ratchet `fallow-baselines/health.json` (per R7, KTD3).
- **Execution note:** Add characterization tests for extracted pure helpers before refactoring hook/store orchestration.
- **Patterns to follow:** `.fallowrc.json` zone rules (`hooks` may import `hooks`, `stores`, `lib`; `stores` may import `stores`, `lib`).
- **Test scenarios:**
  - Draft state initialization, dirty tracking, and magic-enrichment merge behavior extracted from `hooks/use-transaction-draft.ts`.
  - Review selection, bulk action state transitions, and triage verdict resolution extracted from `hooks/use-transaction-review.ts` and `hooks/use-triage-verdict.ts`.
  - Inspector selection/navigation state transitions extracted from `hooks/use-transaction-inspector.ts`.
  - Polling interval/backoff and freshness comparison logic extracted from `hooks/use-ledger-freshness-polling.ts`.
  - Manual import store step transitions and reset behavior extracted from `stores/manual-import-store.ts`.
- **Verification:** `bun run test`, `bun run typecheck`, `bun run lint`, `bunx fallow architecture`, and `bunx fallow health` pass with 0 high/critical findings and 0 functions >60 LOC in `hooks/` and `stores/`.

### U4. Refactor Settings & Sync UI hotspots

- **Goal:** Eliminate all high-severity complexity findings and ≥150 LOC components across Settings and Sync UI modules.
- **Requirements:** R2, R3, R6, R7.
- **Dependencies:** U3.
- **Files:**
  - Modify / Split: `components/settings/gmail-senders-tab.tsx` (hotspot 43.4, 335 LOC, 3 high), `components/sync/sync-toast.tsx` (hotspot 40.1, 5 high), `components/settings/ignored-emails-section.tsx` (4 high), `components/settings/learned-sender-policies-section.tsx` (3 high), `components/settings/llm-settings-tab.tsx` (168 LOC), `components/settings/locale-settings-tab.tsx` (1 high), `components/settings/settings-view.tsx` (1 high)
  - Create: Co-located sibling subcomponents and view-model helpers in `components/settings/` and `components/sync/` (per KTD4)
  - Modify: Direct caller imports (per KTD2) and `fallow-baselines/health.json`
- **Approach:**
  1. Split `GmailSendersTab` (335 LOC) and `LlmSettingsTab` (168 LOC) into focused subcomponents (form/dialog, list rows, action bars) and pure formatting/state helpers.
  2. Simplify branching logic in `sync-toast.tsx` (5 high), `ignored-emails-section.tsx` (4 high), and `learned-sender-policies-section.tsx` (3 high) by extracting status-mapping helpers and sub-views.
  3. Update caller imports directly and ratchet `fallow-baselines/health.json`.
- **Patterns to follow:** Existing multi-file component decomposition in `components/accounts/` (`accounts-view.tsx`, `accounts-view-dialogs.tsx`, `accounts-view-sections.tsx`).
- **Test scenarios:**
  - Pure status-message and policy-formatting helpers extracted from `sync-toast.tsx` or settings sections: unit tested via `bun test` for all sync states (running, succeeded, partial, failed).
  - UI components: verified via `bun run typecheck`, `bun run lint`, and `bun run build` (per R6).
- **Verification:** `bun run test`, `bun run typecheck`, `bun run lint`, `bun run build`, and `bunx fallow health` pass with 0 high/critical findings and 0 ≥150 LOC components in `components/settings/` and `components/sync/`.

### U5. Refactor Transactions & Transfer UI hotspots

- **Goal:** Eliminate all high-severity complexity findings and ≥150 LOC components across Transactions and Transfer UI modules, including `transfer-draft.ts`.
- **Requirements:** R2, R3, R5, R6, R7.
- **Dependencies:** U3.
- **Files:**
  - Modify / Split: `components/transactions/transactions-view.tsx` (305 LOC), `components/transactions/transaction-list.tsx` (202 LOC, 2 high), `components/transactions/transaction-list-filters.tsx` (162 LOC, 2 high), `components/transactions/manual-merge-dialog.tsx` (162 LOC), `components/transactions/add-transaction-dialog.tsx` (1 high), `components/transactions/skipped-transactions-list.tsx` (1 high), `components/transactions/triage-undo-toast.tsx` (1 high), `components/transactions/transaction-form.tsx` (1 high), `components/transactions/transaction-inspector-drawer.tsx` (1 high), `components/transactions/transaction-ledger-dialogs.tsx` (2 high), `components/transactions/inspector-review-actions.tsx` (1 high), `components/transfer/transfer-draft.ts` (3 high), `components/transfer/transfer-form-dialog.tsx` (2 high), `components/transfer/transfer-fields.tsx` (1 high), `components/transfer/transfer-match-picker.tsx` (1 high)
  - Create: `components/transfer/transfer-draft.test.ts` (characterization tests for pure draft logic) plus co-located sibling subcomponents in `components/transactions/` and `components/transfer/`
  - Modify: Direct caller imports (per KTD2) and `fallow-baselines/health.json`
- **Approach:**
  1. Write `components/transfer/transfer-draft.test.ts` before refactoring `components/transfer/transfer-draft.ts` (per R5).
  2. Split monolithic transaction components (`ConfiguredTransactionsView`, `TransactionList`, `TransactionListFilters`, `ManualMergeDialog`) into cohesive sibling subcomponents under 150 LOC.
  3. Simplify high-complexity branching in transaction dialogs, inspector actions, and transfer form components.
  4. Update caller imports directly and ratchet `fallow-baselines/health.json`.
- **Patterns to follow:** Existing `components/transactions/transaction-list-bulk-bar.tsx` sibling extraction pattern.
- **Test scenarios:**
  - Transfer draft validation, currency/account matching, and payload building in `components/transfer/transfer-draft.test.ts` for same-account rejection, cross-currency handling, and edit-mode hydration.
  - UI components: verified via `bun run typecheck`, `bun run lint`, and `bun run build` (per R6).
- **Verification:** `bun run test`, `bun run typecheck`, `bun run lint`, `bun run build`, and `bunx fallow health` pass with 0 high/critical findings and 0 ≥150 LOC components in `components/transactions/` and `components/transfer/`.

### U6. Refactor Import, Accounts, Tags, Categories, and Dashboard/Shell UI hotspots

- **Goal:** Eliminate all remaining high-severity complexity findings and ≥150 LOC components across Import, Accounts, Tags, Categories, Dashboard, and App Shell.
- **Requirements:** R2, R3, R5, R6, R7.
- **Dependencies:** U3.
- **Files:**
  - Modify / Split: `components/import/import-json-input.tsx` (218 LOC, 1 high), `components/import/import-preview-step.tsx` (185 LOC, 1 high), `components/import/import-prompt-step.tsx` (184 LOC, 1 high), `components/import/import-preview-row.tsx` (1 high), `components/import/import-validation-helpers.ts` (1 high), `components/accounts/account-form-dialog.tsx` (223 LOC, 1 high), `components/accounts/merge-account-dialog.tsx` (1 high), `components/accounts/account-details-tab.tsx` (1 high), `components/tags/tag-multi-select.tsx` (283 LOC, 2 high), `components/tags/tag-editor.tsx` (1 high), `components/categories/categories-tags-view.tsx` (2 high), `components/categories/category-editor.tsx` (1 high), `components/app-shell.tsx` (171 LOC, 2 high), `components/date-picker.tsx` (1 high), `components/dashboard/breakdown-panels.tsx` (1 high), `components/dashboard/dashboard-charts.tsx` (1 high), `components/dashboard/monthly-summary.tsx` (1 high), `components/theme-provider.tsx` (1 high)
  - Create: `components/import/import-validation-helpers.test.ts` plus co-located sibling subcomponents
  - Modify: Direct caller imports (per KTD2) and `fallow-baselines/health.json`
- **Approach:**
  1. Write `components/import/import-validation-helpers.test.ts` before refactoring `import-validation-helpers.ts` (per R5).
  2. Split monolithic components (`TagMultiSelect` 283 LOC, `AccountFormDialog` 223 LOC, `ImportJsonInput` 218 LOC, `ImportPreviewStep` 185 LOC, `ImportPromptStep` 184 LOC, `AppShell` 171 LOC) into focused sibling subcomponents under 150 LOC.
  3. Reduce complexity in remaining dashboard, date-picker, category, and theme-provider components.
  4. Update caller imports directly and perform the final `fallow-baselines/health.json` ratchet.
- **Patterns to follow:** Existing `components/accounts/` and `components/dashboard/` modular layouts.
- **Test scenarios:**
  - Import validation helpers in `components/import/import-validation-helpers.test.ts` covering valid rows, duplicate detection, invalid dates/amounts, and empty input arrays.
  - UI components: verified via `bun run typecheck`, `bun run lint`, and `bun run build` (per R6).
- **Verification:** `bun run test`, `bun run typecheck`, `bun run lint`, `bun run build`, `bunx fallow architecture`, and `bunx fallow health` pass with 0 critical/high findings and 0 in-scope large functions across the entire repository.

---

## Verification Contract

| Gate | Command | Scope | Pass Criterion |
| --- | --- | --- | --- |
| Unit & characterization tests | `bun run test` | U1–U6 | All existing and new `*.test.ts` suites pass with 0 failures |
| TypeScript typecheck | `bun run typecheck` | U2–U6 | `tsc --noEmit` exits 0 with 0 errors |
| Linting | `bun run lint` | U2–U6 | ESLint exits 0 with 0 errors |
| Production build | `bun run build` | U4–U6 | `next build` completes with 0 errors |
| Architecture boundaries | `bunx fallow architecture` | U2–U6 | 0 circular dependencies and 0 zone boundary violations |
| Complexity & health gate | `bunx fallow health --hotspots --complexity` | U1–U6 | 0 critical/high complexity findings in app code; 0 `lib/`/`hooks/` functions >60 LOC; 0 non-UI components ≥150 LOC |

---

## Definition of Done

- All 6 implementation units (`U1`–`U6`) are complete and verified against the Verification Contract.
- `fallow-baselines/health.json` is ratcheted down with zero critical or high-severity entries remaining.
- All caller imports are updated directly with no leftover dead re-export facades or abandoned experimental files.
- `bunx fallow audit` passes on the final changeset.

---

## Sources & Research

- Design decisions: origin design interview (doc removed in slimming sweep; see git history)
- Fallow configuration and zone boundaries: `.fallowrc.json`
- Current health baseline: `fallow-baselines/health.json`
- Package scripts and dependencies: `package.json`
- Domain vocabulary: `CONCEPTS.md`
