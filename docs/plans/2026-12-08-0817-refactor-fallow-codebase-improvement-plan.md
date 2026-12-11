---
title: Fallow Codebase Improvement - Plan
type: refactor
date: 2026-12-08
artifact_contract: ce-unified-plan/v1
product_contract_source: legacy-requirements
execution: code
---

# Fallow Codebase Improvement - Plan

## Goal Capsule

- **Objective:** Eliminate dead app-level exports/types, code duplication, and all critical complexity hotspots across the frontend codebase while enforcing 3-layer architecture boundaries so future changes stay maintainable and statically verified.
- **Means:** Multi-commit, two-phase cleanup and refactoring driven by Fallow (`v3.54.0`) with `.fallowrc.json` boundary/ignore rules and shrink-only baseline pruning (KTD1, KTD2, KTD3).
- **Authority:** this plan's Product Contract (incorporating the origin design doc, removed in slimming sweep; see git history) is the origin Product Contract; this plan governs implementation sequencing and verification.
- **Execution profile:** Multiple small, category- and feature-folder-scoped commits on one branch, verified after every unit.
- **Stop conditions:** Stop if a 3-layer boundary rule exposes an unexpected architectural cycle requiring product-level redesign, or if a hotspot refactor breaks existing tests or `bun run build` in a way that cannot be resolved without changing user-visible behavior.

---

## Product Contract

### Summary

Clean up the frontend codebase in `spender-note-local` using the Fallow static analysis baseline: configure `.fallowrc.json` to exclude generated shadcn primitives (`components/ui/**`) from unused-export/unused-type rules and enforce 3-layer architecture boundaries; remove app-level unused value exports and un-export file-local types; eliminate all 6 duplication clone groups; sweep all 67 critical complexity hotspots in two phases (pure logic first with unit tests, then React UI views in feature-folder batches); and prune `fallow-baselines/` so duplication is zero-debt and remaining baselines are shrink-only.

### Problem Frame

Fallow (`v3.54.0`) reported 104 dead-code findings (after whitelisting `**/*.test.{ts,tsx}`), 144 health findings above complexity/size thresholds (67 critical), 6 duplication clone groups (157 lines), and no enforced architecture boundaries. Without targeted cleanup and boundary rules, large stateful views and unguarded imports increase maintenance cost and regression risk.

### Key Decisions

- **Exclude `components/ui/**` from unused-export/unused-type rules** — keeps generated shadcn primitives aligned with upstream CLI updates (origin design interview, Q2; doc removed in slimming sweep, see git history). Governs R1.
- **Scope covers Tracks B, C, D, and E; skip Track A** — cleans app dead code, all 67 critical complexity hotspots, all 6 clone groups, and 3-layer boundaries while deferring the 5 unused dependencies and `components/ui/collapsible.tsx` (origin design interview, Q1, Q4; doc removed in slimming sweep, see git history). Governs R2, R3, R4, R5, R6.
- **Un-export file-local types rather than disabling `unused-types`** — preserves type checking and keeps Fallow's `unused-types` signal active for real dead domain types (origin design interview, Q5; doc removed in slimming sweep, see git history). Governs R2.
- **Enforce standard 3-layer boundaries** — prevents upward imports from `lib/`, `stores/`, `hooks/`, and `components/` without over-constraining cross-feature UI composition (origin design interview, Q6; doc removed in slimming sweep, see git history). Governs R5.
- **Two-phase critical sweep with small verified commits** — refactors pure logic first with unit tests, then React UI views in feature-folder batches verified with `bun run build`, `bun run typecheck`, `bun run lint`, `bun test`, and `fallow audit` (origin design interview, Q3, Q7; doc removed in slimming sweep, see git history). Governs R3, R6.
- **Remove `dupes.json` baseline and prune `dead-code.json` and `health.json`** — makes duplication zero-debt while keeping intentionally deferred items from blocking future work (origin design interview, Q8; doc removed in slimming sweep, see git history). Governs R7.

### Requirements

**Configuration and Architecture**

- R1. `.fallowrc.json` excludes `components/ui/**` from `unused-exports` and `unused-types` rules so generated shadcn primitives remain intact.
- R5. `.fallowrc.json` enforces 3-layer architecture boundaries: `lib/` cannot import `components/`, `hooks/`, `stores/`, or `app/`; `stores/` and `hooks/` cannot import `components/` or `app/`; `components/` cannot import `app/`.

**Dead Code and Duplication**

- R2. All 3 app-level unused value exports (`components/transactions/transaction-form.tsx:TransactionTagsField`, `hooks/use-toast-timer.ts:useToastTimer`, `lib/categories.ts:DEFAULT_CATEGORY_DEFINITIONS`) are verified with `fallow dead-code --trace` and removed or un-exported, and all 45 file-local unused exported types in app code have their `export` keyword removed (or are deleted if completely unused).
- R4. All 6 duplication clone groups (157 duplicated lines across 8 files) are consolidated so `fallow dupes` reports 0 clone groups.

**Complexity Hotspots**

- R3. All 67 critical health findings reported by `fallow health` are resolved by genuinely simplifying control flow or extracting cohesive helpers/sub-components (never by extracting single-use helpers solely to game per-function complexity scores).
- R6. Pure logic refactors (`lib/`, `stores/`, `hooks/`, and pure helper modules) land before React UI view refactors and add unit tests covering extracted logic; UI refactors land in feature-folder batches and preserve existing user-visible behavior.

**Baselines**

- R7. After the sweep, `fallow-baselines/dupes.json` is deleted (and removed from `.fallowrc.json`), `fallow-baselines/dead-code.json` and `fallow-baselines/health.json` are pruned with `fallow baselines prune`, and `fallow --fail-on-issues` exits `0`.

### Success Criteria

- `fallow dupes --format json --quiet` reports `0` clone groups with no dupes baseline configured.
- `fallow architecture --format json --quiet` reports `0` boundary violations and `0` circular dependencies.
- `fallow health --no-baseline --format json --quiet` reports `0` critical findings (`severity_critical_count === 0`).
- `fallow dead-code --no-baseline --format json --quiet` reports `0` unused exports and `0` unused types in app code (only the deferred Track A items remain in `fallow-baselines/dead-code.json`).
- `bun run build`, `bun run typecheck`, `bun run lint`, `bun test`, and `fallow --fail-on-issues` all pass.

### Scope Boundaries

- **Deferred for later:** Track A (removing the 5 unused dependencies `@shadcn/react`, `cmdk`, `embla-carousel-react`, `input-otp`, `react-resizable-panels` and `components/ui/collapsible.tsx`) and the 77 non-critical (high/moderate) health findings remain baselined.
- **Out of scope:** Backend Go code (`cmd/`, `internal/`), visual redesigns, and behavioral feature changes.

### Sources

- Origin design document: removed in slimming sweep; pre-removal version in git history.
- Fallow configuration: `.fallowrc.json`
- Existing baselines: `fallow-baselines/dead-code.json`, `fallow-baselines/health.json`, `fallow-baselines/dupes.json`

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Scoped overrides for shadcn primitives** (session-settled: user-approved — chosen over pruning `components/ui/*` or keeping them baselined: preserves clean `shadcn` CLI updates). Use `.fallowrc.json` `overrides` targeting `components/ui/**` to turn off `unused-exports` and `unused-types` (and evaluate whether the 3 critical findings in generated `components/ui/chart.tsx` should be simplified or scoped under the same override; default to simplifying them unless they are pure upstream shadcn boilerplate). Governs R1.
- KTD2. **3-layer boundary zones** (session-settled: user-approved — chosen over minimal `lib/`-only or strict cross-feature isolation: enforces clean layering without blocking cross-feature UI reuse). Configure `boundaries` in `.fallowrc.json` with zones for `lib`, `stores`, `hooks`, `components`, and `app`, disallowing upward imports per R5. Governs R5.
- KTD3. **Control-flow simplification over single-use extraction** — Per Fallow's `expanded_cognitive` check, refactoring a critical hotspot must simplify branching (early returns, lookup maps, state-machine/reducer decomposition, cohesive sub-components with clear props) rather than wrapping a block in a single-use helper function. Governs R3.
- KTD4. **Co-locate duplication fixes with owning hotspot batches** — 3 of the 6 clone groups live inside `components/accounts/accounts-view.tsx`, `components/settings/llm-settings-tab.tsx`, and `components/import/manual-import-view.tsx`, and the other 3 live across sibling tabs/inputs in `accounts`, `settings`, and `import`. Resolving each clone group inside its feature-folder batch avoids touching the same files twice. Governs R4.

### Sequencing

1. **Config & boundaries first (U1):** Lock in `.fallowrc.json` overrides and 3-layer boundaries before moving code so every subsequent refactor is checked against the real rules.
2. **Mechanical dead-code cleanup (U2):** Clear the 3 app unused exports and 45 file-local exported types in one clean commit before behavioral refactors begin.
3. **Phase 1 — Pure logic & hooks (U3, U4):** Simplify all 20 pure-logic/hook critical findings (`lib/`, `hooks/`, `transfer-draft.ts`, `import-preview-helpers.ts`) with unit tests.
4. **Phase 2 — React UI views + duplication (U5–U9):** Refactor the remaining 47 UI critical findings and all 6 clone groups in 5 feature-folder batches, verifying `bun run build` after each.
5. **Baseline cleanup (U10):** Delete `dupes.json`, prune `dead-code.json` and `health.json`, and run the full verification suite.

---

## Implementation Units

| U-ID | Title | Primary files touched | Depends on |
| --- | --- | --- | --- |
| U1 | Configure `.fallowrc.json` overrides and 3-layer boundaries | `.fallowrc.json` | — |
| U2 | Remove app unused exports and un-export file-local types | `components/transactions/transaction-form.tsx`, `hooks/use-toast-timer.ts`, `lib/categories.ts`, ~20 component files | U1 |
| U3 | Phase 1A: Pure logic hotspots in `lib/` (13 critical) | `lib/manual-import.ts`, `lib/transaction-draft.ts`, `lib/account-form.ts`, `lib/format.ts`, `lib/transaction-ledger.ts`, `lib/api/transactions.ts` | U1 |
| U4 | Phase 1B: Hook and draft-helper hotspots (7 critical) | `hooks/use-transaction-draft.ts`, `hooks/use-transaction-review.ts`, `hooks/use-transaction-inspector.ts`, `components/transfer/transfer-draft.ts`, `components/import/import-preview-helpers.ts` | U3 |
| U5 | Phase 2A: `components/accounts/` hotspots (5) + 3 clones | `components/accounts/reconcile-account-dialog.tsx`, `accounts-view.tsx`, `merge-account-dialog.tsx`, `account-card.tsx`, `account-details-tab.tsx`, `account-identifiers-tab.tsx` | U2, U4 |
| U6 | Phase 2B: `components/settings/` hotspots (7) + 2 clones | `components/settings/llm-settings-tab.tsx`, `locale-settings-tab.tsx`, `ignored-emails-section.tsx`, `learned-sender-policies-section.tsx`, `gmail-connection-card.tsx`, `gmail-senders-tab.tsx` | U2, U4 |
| U7 | Phase 2C: `components/import/` hotspots (6) + 1 clone | `components/import/manual-import-view.tsx`, `import-json-input.tsx`, `import-preview-step.tsx`, `import-preview-row.tsx`, `import-prompt-step.tsx` | U2, U4 |
| U8 | Phase 2D: `components/transactions/` hotspots (13) | `components/transactions/transactions-view.tsx`, `manual-merge-dialog.tsx`, `transaction-inspector-form.tsx`, `skipped-transactions-list.tsx`, `add-transaction-dialog.tsx`, `transaction-list.tsx`, `transaction-form.tsx`, `transaction-list-bulk-bar.tsx`, `transaction-row.tsx`, `transaction-list-filters.tsx` | U2, U4 |
| U9 | Phase 2E: Remaining UI hotspots (16) | `components/transfer/*`, `components/dashboard/*`, `components/sync/sync-toast.tsx`, `components/categories/*`, `components/tags/tag-multi-select.tsx`, `components/date-picker.tsx`, `components/ui/chart.tsx` | U2, U4 |
| U10 | Prune baselines and remove `dupes.json` | `.fallowrc.json`, `fallow-baselines/dead-code.json`, `fallow-baselines/health.json`, `fallow-baselines/dupes.json` | U5, U6, U7, U8, U9 |

### U1. Configure `.fallowrc.json` overrides and 3-layer boundaries

- **Goal:** Exclude `components/ui/**` from `unused-exports` and `unused-types` and enforce 3-layer architecture boundaries in `.fallowrc.json`.
- **Requirements:** R1, R5
- **Files:** `.fallowrc.json`
- **Approach:** Add `overrides` for `components/ui/**` disabling `unused-exports` and `unused-types` (KTD1). Add `boundaries` defining `lib`, `stores`, `hooks`, `components`, and `app` zones with upward imports disallowed (KTD2). Run `fallow architecture` to confirm 0 existing violations (if any exist, fix the offending import in this unit or flag if it requires architectural redesign).
- **Test Scenarios:** `fallow doctor` passes; `fallow architecture` exits `0` with 0 boundary violations; `fallow dead-code --no-baseline` reports 0 unused exports/types under `components/ui/**`.
- **Verification:** `./node_modules/.bin/fallow doctor --format json --quiet`, `./node_modules/.bin/fallow architecture --format json --quiet`.

### U2. Remove app unused exports and un-export file-local types

- **Goal:** Eliminate all 3 unused app value exports and all 45 file-local unused exported types.
- **Requirements:** R2
- **Files:** `components/transactions/transaction-form.tsx`, `hooks/use-toast-timer.ts`, `lib/categories.ts`, and all app files containing the 45 unused exported types reported by `fallow dead-code --no-baseline --unused-types`.
- **Approach:** Run `fallow dead-code --trace` on each of the 3 unused value exports before removing or un-exporting. Remove the `export` keyword from all 45 file-local types (deleting any that are unused even locally).
- **Test Scenarios:** `fallow dead-code --no-baseline --unused-exports --unused-types` returns 0 findings; `bun run typecheck`, `bun run lint`, and `bun test` pass.
- **Verification:** `./node_modules/.bin/fallow dead-code --no-baseline --unused-exports --unused-types --format json --quiet`, `bun run typecheck`, `bun run lint`, `bun test`.

### U3. Phase 1A: Pure logic hotspots in `lib/` (13 critical)

- **Goal:** Resolve all 13 critical complexity findings in `lib/` while strengthening unit test coverage.
- **Requirements:** R3, R6
- **Files:** `lib/manual-import.ts`, `lib/transaction-draft.ts`, `lib/account-form.ts`, `lib/format.ts`, `lib/transaction-ledger.ts`, `lib/api/transactions.ts`, and matching `*.test.ts` files (`lib/manual-import.test.ts`, `lib/transaction-draft.test.ts`, `lib/account-form.test.ts`, `lib/format.test.ts`, `lib/transaction-ledger.test.ts`).
- **Approach:** Simplify control flow in `rows` and `parseManualImportJson` (`lib/manual-import.ts`), `buildInspectorPatch`, `mergeEnrichedPreviewTags`, `applyMagicPreview`, and `transactionDraftReducer` (`lib/transaction-draft.ts`), `parseAccountFormPayload` (`lib/account-form.ts`), `utcToTimeInputValue`, `dateTimeInputToUtcIso`, and `utcToDateInputValue` (`lib/format.ts`), `buildLedgerParams` (`lib/transaction-ledger.ts`), and `appendTransactionFilterParams` / `queryFn` (`lib/api/transactions.ts`) per KTD3. Add unit tests for any newly extracted pure helpers.
- **Test Scenarios:** All existing `lib/*.test.ts` tests pass plus new unit tests covering edge cases of extracted parsers/formatters/reducers; `fallow health --no-baseline` reports 0 critical findings under `lib/`.
- **Verification:** `bun test`, `bun run typecheck`, `bun run lint`, `./node_modules/.bin/fallow audit --format json --quiet`.

### U4. Phase 1B: Hook and draft-helper hotspots (7 critical)

- **Goal:** Resolve all 4 critical findings in `hooks/`, 2 in `components/transfer/transfer-draft.ts`, and 1 in `components/import/import-preview-helpers.ts`.
- **Requirements:** R3, R6
- **Files:** `hooks/use-transaction-draft.ts`, `hooks/use-transaction-review.ts`, `hooks/use-transaction-inspector.ts`, `components/transfer/transfer-draft.ts`, `components/import/import-preview-helpers.ts`, `components/import/import-preview-helpers.test.ts`, and new `components/transfer/transfer-draft.test.ts`.
- **Approach:** Simplify `runMagicEnrich`, `useTransactionReview` (`write`), `useTransactionInspector`, `buildTransferItem`, `initialDraft`, and `computePreviewSummaryStats` per KTD3. Add unit tests for `transfer-draft.ts` and any extracted pure helpers.
- **Test Scenarios:** `bun test` passes including `transfer-draft.test.ts` and `import-preview-helpers.test.ts`; `fallow health --no-baseline` reports 0 critical findings in `hooks/`, `transfer-draft.ts`, and `import-preview-helpers.ts`.
- **Verification:** `bun test`, `bun run typecheck`, `bun run lint`, `./node_modules/.bin/fallow audit --format json --quiet`.

### U5. Phase 2A: `components/accounts/` hotspots (5) + 3 clones

- **Goal:** Resolve all 5 critical complexity findings and 3 duplication clone groups in `components/accounts/`.
- **Requirements:** R3, R4, R6
- **Files:** `components/accounts/reconcile-account-dialog.tsx`, `components/accounts/accounts-view.tsx`, `components/accounts/merge-account-dialog.tsx`, `components/accounts/account-card.tsx`, `components/accounts/account-details-tab.tsx`, `components/accounts/account-identifiers-tab.tsx`.
- **Approach:** Extract cohesive sub-components and shared account-tab/section helpers to eliminate the 2 clone groups in `accounts-view.tsx` and the 1 clone group shared between `account-details-tab.tsx` and `account-identifiers-tab.tsx` (KTD4), while simplifying control flow in all 5 critical components (KTD3).
- **Test Scenarios:** `bun run build`, `bun run typecheck`, `bun run lint`, `bun test` pass; 0 critical health findings and 0 dupes in `components/accounts/`.
- **Verification:** `bun run build`, `bun run typecheck`, `bun run lint`, `bun test`, `./node_modules/.bin/fallow audit --format json --quiet`.

### U6. Phase 2B: `components/settings/` hotspots (7) + 2 clones

- **Goal:** Resolve all 7 critical complexity findings and 2 duplication clone groups in `components/settings/`.
- **Requirements:** R3, R4, R6
- **Files:** `components/settings/llm-settings-tab.tsx`, `components/settings/locale-settings-tab.tsx`, `components/settings/ignored-emails-section.tsx`, `components/settings/learned-sender-policies-section.tsx`, `components/settings/gmail-connection-card.tsx`, `components/settings/gmail-senders-tab.tsx`.
- **Approach:** Decompose `LlmSettingsTab` (cyclomatic 60) and `LocaleSettingsTab` (cyclomatic 37) into cohesive form/status sub-components, simplify `IgnoredEmailsSection`, `LearnedSenderPoliciesSection`, and `GmailConnectionCard`, and deduplicate the clone groups in `llm-settings-tab.tsx` and `gmail-senders-tab.tsx` / `locale-settings-tab.tsx` (KTD3, KTD4).
- **Test Scenarios:** `bun run build`, `bun run typecheck`, `bun run lint`, `bun test` pass; 0 critical health findings and 0 dupes in `components/settings/`.
- **Verification:** `bun run build`, `bun run typecheck`, `bun run lint`, `bun test`, `./node_modules/.bin/fallow audit --format json --quiet`.

### U7. Phase 2C: `components/import/` hotspots (6) + 1 clone

- **Goal:** Resolve all 6 remaining UI critical complexity findings and 1 duplication clone group in `components/import/`.
- **Requirements:** R3, R4, R6
- **Files:** `components/import/manual-import-view.tsx`, `components/import/import-json-input.tsx`, `components/import/import-preview-step.tsx`, `components/import/import-preview-row.tsx`, `components/import/import-prompt-step.tsx`.
- **Approach:** Simplify `ManualImportView`, `ImportJsonInput`, `ImportPreviewStep`, `ImportPreviewRow`, and `ImportPromptStep`, and consolidate the clone group shared between `import-json-input.tsx` and `manual-import-view.tsx` (KTD3, KTD4).
- **Test Scenarios:** `bun run build`, `bun run typecheck`, `bun run lint`, `bun test` pass; 0 critical health findings and 0 dupes in `components/import/`.
- **Verification:** `bun run build`, `bun run typecheck`, `bun run lint`, `bun test`, `./node_modules/.bin/fallow audit --format json --quiet`.

### U8. Phase 2D: `components/transactions/` hotspots (13)

- **Goal:** Resolve all 13 critical complexity findings in `components/transactions/`.
- **Requirements:** R3, R6
- **Files:** `components/transactions/transactions-view.tsx`, `components/transactions/manual-merge-dialog.tsx`, `components/transactions/transaction-inspector-form.tsx`, `components/transactions/skipped-transactions-list.tsx`, `components/transactions/add-transaction-dialog.tsx`, `components/transactions/transaction-list.tsx`, `components/transactions/transaction-form.tsx`, `components/transactions/transaction-list-bulk-bar.tsx`, `components/transactions/transaction-row.tsx`, `components/transactions/transaction-list-filters.tsx`.
- **Approach:** Decompose `TransactionsView` (605 LOC, cognitive 70), `ManualMergeDialog`, and `InspectorForm` into focused sub-components and pure helpers, and simplify branching in the remaining 10 critical functions (KTD3).
- **Test Scenarios:** `bun run build`, `bun run typecheck`, `bun run lint`, `bun test` pass; 0 critical health findings in `components/transactions/`.
- **Verification:** `bun run build`, `bun run typecheck`, `bun run lint`, `bun test`, `./node_modules/.bin/fallow audit --format json --quiet`.

### U9. Phase 2E: Remaining UI hotspots (16)

- **Goal:** Resolve the remaining 16 critical complexity findings across `transfer`, `dashboard`, `sync`, `categories`, `tags`, `date-picker`, and `ui/chart`.
- **Requirements:** R3, R6
- **Files:** `components/transfer/transfer-fields.tsx`, `components/transfer/transfer-form-dialog.tsx`, `components/transfer/transfer-match-picker.tsx`, `components/dashboard/dashboard-view.tsx`, `components/dashboard/breakdown-panels.tsx`, `components/sync/sync-toast.tsx`, `components/categories/categories-tags-view.tsx`, `components/categories/category-editor.tsx`, `components/tags/tag-multi-select.tsx`, `components/date-picker.tsx`, `components/ui/chart.tsx`.
- **Approach:** Simplify control flow and extract cohesive helpers/sub-components across each module (KTD3). For `components/ui/chart.tsx`, simplify the 3 critical functions directly (or, if upstream shadcn boilerplate makes modification brittle, document and exclude under KTD1).
- **Test Scenarios:** `bun run build`, `bun run typecheck`, `bun run lint`, `bun test` pass; `fallow health --no-baseline` reports `severity_critical_count === 0`.
- **Verification:** `bun run build`, `bun run typecheck`, `bun run lint`, `bun test`, `./node_modules/.bin/fallow health --no-baseline --format json --quiet`.

### U10. Prune baselines and remove `dupes.json`

- **Goal:** Remove the empty duplication baseline and prune resolved entries from dead-code and health baselines.
- **Requirements:** R7
- **Files:** `.fallowrc.json`, `fallow-baselines/dead-code.json`, `fallow-baselines/health.json`, `fallow-baselines/dupes.json` (delete).
- **Approach:** Delete `fallow-baselines/dupes.json`, remove `baselines.dupes` from `.fallowrc.json`, and run `./node_modules/.bin/fallow baselines prune` on the remaining baselines.
- **Test Scenarios:** `fallow --fail-on-issues` exits `0`; `fallow dupes` reports 0 clone groups without a baseline; `fallow architecture` reports 0 violations.
- **Verification:** `./node_modules/.bin/fallow --fail-on-issues --format json --quiet`, `./node_modules/.bin/fallow architecture --format json --quiet`, `bun run build`, `bun run typecheck`, `bun run lint`, `bun test`.

---

## Verification Contract

| Command | Applies to | Pass condition |
| --- | --- | --- |
| `bun run typecheck` | Every unit | Exit `0`, zero TypeScript diagnostics |
| `bun run lint` | Every unit | Exit `0`, zero ESLint errors |
| `bun test` | Every unit | Exit `0`, all unit tests pass |
| `bun run build` | U5–U10 (UI batches and final) | Exit `0`, clean Next.js production build |
| `./node_modules/.bin/fallow audit --format json --quiet` | Every unit | Verdict `pass` (no new findings introduced) |
| `./node_modules/.bin/fallow architecture --format json --quiet` | U1, U10 | `0` boundary violations, `0` circular dependencies |
| `./node_modules/.bin/fallow dupes --format json --quiet` | U5–U7, U10 | `0` clone groups by U7 and U10 |
| `./node_modules/.bin/fallow health --no-baseline --format json --quiet` | U9, U10 | `severity_critical_count === 0` |
| `./node_modules/.bin/fallow --fail-on-issues --format json --quiet` | U10 | Exit `0` against pruned baselines |

---

## Definition of Done

- All 10 units (U1–U10) are committed in small, verified commits matching their unit boundaries.
- Every Verification Contract command passes with zero errors.
- `fallow-baselines/dupes.json` is deleted, `dead-code.json` and `health.json` are pruned, and `fallow --fail-on-issues` exits `0`.
- No abandoned experimental code, leftover debug logs, or single-use complexity-gaming wrappers remain in the diff.
