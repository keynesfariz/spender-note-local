---
title: "Refactor Transaction Draft & Magic Enrichment into a Deep Module"
type: refactor
date: 2026-12-01
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
status: ready-for-execution
---

# Refactor Transaction Draft & Magic Enrichment into a Deep Module

## Goal Capsule

- **Objective:** Consolidate transaction draft initialization, dirty-field tracking, **Magic enrichment** application, inline **Tag** creation concurrency guards, and save/Combine payload building into a single deep, unit-testable module shared by both **Transaction details (inspector)** and **Combine** (`manual-merge-dialog.tsx`), and remove unused form dependencies (`@tanstack/react-form`, `@tanstack/react-form-nextjs`, `valibot`).
- **Primary Actor:** Maintainers and AI agents modifying transaction editing or **Combine** flows, and end users editing transactions with **Magic enrichment** and inline **Tag** creation.
- **In Scope:**
  - Deepening the transaction draft + **Magic enrichment** lifecycle across `components/transactions/transaction-inspector-form.tsx` and `components/transactions/manual-merge-dialog.tsx`.
  - Consolidating `lib/transaction-inspector-patch.ts` and `components/transactions/magic-enrich-draft.ts` into a pure draft state-machine core with a thin React hook adapter (Approach A).
  - Fixing small draft/enrichment quirks surfaced during the refactor (e.g., dirty-field drift after **Magic enrichment**, stale baseline currency checks, tag-create race guards).
  - Removing unused `@tanstack/react-form`, `@tanstack/react-form-nextjs`, and `valibot` packages from `package.json`.
  - Unit-testing the full draft lifecycle (init → edit → Magic enrichment → tag-create guard → patch/Combine payload) through the module's interface.
- **Out of Scope:**
  - Refactoring `add-transaction-dialog.tsx`, `transfer-form-dialog.tsx`, or other non-draft dialogs.
  - Adopting `@tanstack/react-form` or `@tanstack/react-form-nextjs` (evaluated and settled via `ce-pov`: Reject `@tanstack/react-form-nextjs`, Hold `@tanstack/react-form`).
  - Backend Go API changes.

---

## Product Contract

### Problem Statement

Transaction draft state and **Magic enrichment** orchestration are currently scattered across 5 files:
- `components/transactions/transaction-inspector-form.tsx` (811 lines, 0 tests) owns `loadDraft`, `edits: Set<InspectorDraftField>`, `editDraft`, and inline **Magic enrichment** state syncing.
- `components/transactions/manual-merge-dialog.tsx` (540 lines, 0 tests) duplicates the same `runEnrichment` → `resolveMagicDraft` → manual `changed.has(...)` state-sync glue and inline **Tag** creation concurrency guard.
- `lib/transaction-inspector-patch.ts` (99 lines) is a single-caller pure function detached from the draft state it depends on.
- `components/transactions/magic-enrich-draft.ts` (200 lines) requires both callers to manually apply changed fields back into local React state.

Real bugs (such as dirty-field drift after **Magic enrichment** or the inline **Tag** creation race documented in `docs/solutions/ui-bugs/magic-enrichment-drops-pending-tag-selection.md`) live in the untested UI glue rather than behind a testable seam.

### Requirements

- **R1 — Single Deep Draft Module (Pure Core + Thin Hook):**
  - Consolidate draft initialization, field edits, dirty-field tracking, **Magic enrichment** merging, **Tag** draft resolution, inline tag-create concurrency locking, and payload/patch building into a pure, framework-free state module (`lib/transaction-draft.ts` or equivalent) wrapped by a thin React hook adapter.
  - Both `transaction-inspector-form.tsx` and `manual-merge-dialog.tsx` consume this module as thin UI shells.
- **R2 — Preserve & Harden Core Draft Behaviors:**
  - Preserve partial-patch semantics for **Transaction details** (only sending edited fields, guarding against stale `baseline.currency`, validating required remark/date/time).
  - Preserve **Combine** payload semantics (summing amounts, shared currency/account rules, resolving draft **Tag** names).
  - Preserve and centralize the concurrency invariant from `docs/solutions/ui-bugs/magic-enrichment-drops-pending-tag-selection.md`: **Magic enrichment** cannot start while an inline **Tag** creation is pending, and the tag picker is disabled while **Magic enrichment** is running.
  - Fix any minor draft/enrichment quirks encountered during consolidation (e.g., dirty-field tracking staying consistent when **Magic enrichment** applies or reverts fields).
- **R3 — Delete Shallow Pass-Throughs:**
  - Absorb `lib/transaction-inspector-patch.ts` (and its tests) into the deepened module so no single-caller detached patch file remains.
  - Fold `magic-enrich-draft.ts` state-sync logic into the same module so callers do not hand-sync `changed.has(...)` fields.
- **R4 — Dependency Cleanup:**
  - Remove unused `@tanstack/react-form`, `@tanstack/react-form-nextjs`, and `valibot` from `package.json` and update `bun.lock`.
- **R5 — Full Lifecycle Test Coverage:**
  - Unit tests exercise the module's interface directly (no React tree mount required) across: initialization, user edits, dirty-field tracking, **Magic enrichment** apply, inline **Tag** creation guard, stale currency guard, and inspector patch / **Combine** payload output.
  - Existing passing tests (`bun test` / `tsc --noEmit` / `eslint`) continue to pass.

### Key Decisions

- **D1 (Hosts):** Cover both **Transaction details** (`transaction-inspector-form.tsx`) and **Combine** (`manual-merge-dialog.tsx`); leave `add-transaction-dialog.tsx` and other forms out of scope.
- **D2 (Architecture — Approach A):** Pure state-machine/reducer core + thin React hook adapter, rather than keeping patch and Magic enrichment helpers detached.
- **D3 (Form Libraries):** Do not adopt `@tanstack/react-form` or `@tanstack/react-form-nextjs` (settled via `ce-pov`); remove all three unused packages (`@tanstack/react-form`, `@tanstack/react-form-nextjs`, `valibot`) from `package.json`.
- **D4 (UX Quirks):** Keep existing user-facing workflows intact while permitting small bug/quirk fixes in draft and **Magic enrichment** state handling.

### Success Criteria

- `transaction-inspector-form.tsx` and `manual-merge-dialog.tsx` no longer duplicate `runEnrichment` / `resolveMagicDraft` / `changed.has(...)` state-sync boilerplate or inline tag-create lock logic.
- Full draft lifecycle (init → edit → Magic enrichment → tag-create guard → patch/Combine payload) is covered by fast, pure unit tests.
- `@tanstack/react-form`, `@tanstack/react-form-nextjs`, and `valibot` are removed from `package.json` with clean typecheck, lint, and tests.

---

## Implementation Plan

### Architecture Overview

We will replace the 5-file split (`transaction-inspector-form.tsx`, `manual-merge-dialog.tsx`, `lib/transaction-inspector-patch.ts`, `components/transactions/magic-enrich-draft.ts`, `components/transactions/magic-enrich.tsx`) with a two-layer deep module:

1. **Pure State-Machine Core — `lib/transaction-draft.ts`**
   - Owns `TransactionDraftState`, `InspectorDraftField`, `MagicField`, `createInspectorDraft`, `createCombineDraft`, `transactionDraftReducer`, `canStartMagicEnrich`, `buildInspectorPatch`, and `buildCombinePayload`.
   - Zero React or TanStack Query imports — 100% deterministic and unit-testable through its interface.
   - Atomically applies **Magic enrichment** previews inside `transactionDraftReducer` (`magic_apply`), updating both field values and `edits` in one transition so dirty-field tracking cannot drift.
2. **Thin React Hook Adapter — `hooks/use-transaction-draft.ts`**
   - Wraps `useReducer(transactionDraftReducer, ...)`, `useMagicEnrich()`, and tag-cache synchronization (`patchTagsQueryCache` moved to `lib/api/tags.ts`).
   - Enforces the inline **Tag** creation / **Magic enrichment** concurrency guard (`tagCreatePending` blocks starting enrichment; `isEnriching` disables the tag picker).

### Implementation Units

#### U1: Remove unused form dependencies
- **Files:** `package.json`, `bun.lock`
- **Action:** Remove `@tanstack/react-form`, `@tanstack/react-form-nextjs`, and `valibot` from `package.json` and refresh `bun.lock` (`bun install`).
- **Verify:** `bun run typecheck` and `bun run lint` pass with no missing-module errors.

#### U2: Move `patchTagsQueryCache` to `lib/api/tags.ts`
- **Files:** `lib/api/tags.ts`
- **Action:** Move `patchTagsQueryCache` from `components/transactions/magic-enrich-draft.ts` into `lib/api/tags.ts` (next to `tagsQuery`, where tag cache management belongs).
- **Verify:** Existing imports continue to typecheck once U3/U4 rewire callers.

#### U3: Create pure `lib/transaction-draft.ts` and comprehensive `lib/transaction-draft.test.ts`
- **Files:** `lib/transaction-draft.ts` (new), `lib/transaction-draft.test.ts` (new)
- **Action:**
  - Implement `createInspectorDraft(tx, timezone)` and `createCombineDraft(transactions, timezone)`.
  - Implement `transactionDraftReducer(state, action)` handling `reset_inspector`, `reset_combine`, `edit`, `set_tag_create_pending`, `magic_start`, `magic_apply`, and `magic_clear`.
  - Absorb `buildInspectorPatch` (normalizing `UNASSIGNED_ACCOUNT` → `null` cleanly) and add `buildCombinePayload(state, transactions, timezone)`.
  - Add `canStartMagicEnrich(state, { isEnriching, extraDisabled })`.
  - Migrate all test cases from `lib/transaction-inspector-patch.test.ts` and `components/transactions/magic-enrich-draft.test.ts` into `lib/transaction-draft.test.ts`, and add lifecycle tests covering:
    - Inspector init → edit → dirty tracking → patch output (including stale `baseline.currency` and required remark/date/time errors).
    - Combine init (sorted primary, unioned tags, joined notes) → edit → Combine payload output.
    - **Magic enrichment** apply updating values + `edits` atomically, preserving `remarkUserEdited` when remark is unchanged, and clearing it when Magic updates remark.
    - Concurrency guard: `canStartMagicEnrich` returns `false` while `tagCreatePending` is `true` or `isEnriching` is `true`.
- **Verify:** `bun test lib/transaction-draft.test.ts` passes.

#### U4: Create `hooks/use-transaction-draft.ts` and rewire both hosts
- **Files:** `hooks/use-transaction-draft.ts` (new), `components/transactions/transaction-inspector-form.tsx`, `components/transactions/manual-merge-dialog.tsx`
- **Action:**
  - Create `useTransactionDraft` wrapping `useReducer`, `useMagicEnrich`, and `patchTagsQueryCache` + `tagsQuery` cache invalidation.
  - Rewire `InspectorForm` in `components/transactions/transaction-inspector-form.tsx` to use `useTransactionDraft`, removing local `loadDraft`, `editDraft`, `tagCreatePending`, `magicStatus`, `magicChangedFields`, and the 50-line `handleMagicEnrich` sync block.
  - Rewire `ManualMergeDialog` in `components/transactions/manual-merge-dialog.tsx` to use `useTransactionDraft`, replacing its 11 draft `useState` hooks, selection-reset boilerplate, duplicated `handleMagicEnrich`, and inline Combine payload builder.
- **Verify:** `bun run typecheck` and `bun run lint` pass.

#### U5: Delete absorbed shallow files and run full verification
- **Files:** Delete `lib/transaction-inspector-patch.ts`, `lib/transaction-inspector-patch.test.ts`, `components/transactions/magic-enrich-draft.ts`, `components/transactions/magic-enrich-draft.test.ts`.
- **Action:** Remove the absorbed files and verify zero dangling imports across the repo.
- **Verify:** Run full verification contract below.

---

### Verification Contract

1. `bun test` — all unit tests pass, including full lifecycle coverage in `lib/transaction-draft.test.ts`.
2. `bun run typecheck` — zero TypeScript errors.
3. `bun run lint` — zero ESLint errors.
4. `bun run build` — production Next.js build succeeds cleanly.
5. `grep -rn "transaction-inspector-patch\|magic-enrich-draft\|@tanstack/react-form\|valibot" app/ components/ lib/ hooks/` — zero matches.

### Definition of Done

- All 5 implementation units (`U1`–`U5`) are complete.
- All 5 verification checks pass.
- `transaction-inspector-form.tsx` and `manual-merge-dialog.tsx` share `useTransactionDraft` with no duplicated **Magic enrichment** or tag-create concurrency glue.
