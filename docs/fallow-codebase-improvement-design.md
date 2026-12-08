# Improve Codebase Using Fallow Reports — Design

This document defines the scoped, multi-commit cleanup and refactoring plan for `spender-note-local` driven by Fallow (`v3.54.0`) static analysis reports. It covers app-level dead-code removal (outside `components/ui/*`), a full two-phase sweep of all 67 critical complexity hotspots, elimination of all 6 duplication clone groups, enforcement of 3-layer architecture boundaries in `.fallowrc.json`, and baseline pruning so future regressions fail fast without blocking on intentionally deferred debt.

## Terms

- **shadcn primitives**: Generated UI building blocks under `components/ui/*` managed by shadcn/ui. *(Avoid: app components, business components)*
- **hotspot**: A function flagged by `fallow health` for high cyclomatic/cognitive complexity or unit size. *(Avoid: bug, lint error)*

## Why

Decide which Fallow findings (dead code, unused dependencies, complexity hotspots, duplication, and architecture rules) to clean up, how aggressively to refactor, and how to keep the codebase clean going forward.

## Locked decisions

### Q1: Improvement tracks in scope

**Decision:** Execute **Track B** (unused exports and types in app code outside `components/ui/*`), **Track C** (complexity hotspots), **Track D** (all 6 duplication clone groups), and **Track E** (architecture boundaries in `.fallowrc.json`). Skip Track A (unused dependencies and `components/ui/collapsible.tsx`) for now.

| Option | ux | correct | risk | cost |
| --- | --- | --- | --- | --- |
| A: Unused dependencies (5 packages) and unused file (`components/ui/collapsible.tsx`) | - | good | good | good |
| **B: Unused exports and types in app code (outside `components/ui/*`)** | **-** | **good** | **good** | **good** |
| **C: Top complexity hotspots (`TransactionsView`, `LlmSettingsTab`, `lib/manual-import.ts`, etc.)** | **-** | **good** | **mixed** | **good** |
| **D: Code duplication (6 clone groups, 157 duplicated lines)** | **-** | **mixed** | **good** | **good** |
| **E: Define architecture boundaries in `.fallowrc.json`** | **-** | **good** | **good** | **good** |

- **Why A lost:** The 5 unused dependencies (`@shadcn/react`, `cmdk`, `embla-carousel-react`, `input-otp`, `react-resizable-panels`) and `components/ui/collapsible.tsx` are intentionally deferred rather than removed in this pass.

### Q2: Handling unused exports in `components/ui/*` (shadcn primitives)

**Decision:** **A — Exclude `components/ui/**` from unused-export/unused-type rules in `.fallowrc.json`.**

| Option | ux | correct | risk | cost |
| --- | --- | --- | --- | --- |
| **A: Exclude `components/ui/**` from unused-export/unused-type rules in `.fallowrc.json`** | **-** | **good** | **good** | **good** |
| B: Delete unused exports and types inside `components/ui/*` | - | mixed | mixed | good |
| C: Leave them in `fallow-baselines/dead-code.json` without changing `.fallowrc.json` | - | mixed | good | good |

Best on every axis; it costs nothing here.
- **Why B lost:** Pruning generated compound sub-components (`DropdownMenuShortcut`, `SelectScrollUpButton`, etc.) creates noisy diffs whenever updating via the shadcn CLI.
- **Why C lost:** Keeping them in the baseline clutters `fallow-baselines/dead-code.json` with noise instead of focusing the baseline on real app code.

### Q3: Commit and verification structure

**Decision:** **A — Small, category-by-category commits (app dead-code, duplication/boundaries, then hotspot refactors) with full verification after each.**

| Option | ux | correct | risk | cost |
| --- | --- | --- | --- | --- |
| **A: Small, category-by-category commits with full verification after each** | **-** | **good** | **good** | **good** |
| B: One single combined cleanup commit covering all selected tracks | - | mixed | poor | good |

Best on every axis; it costs nothing here.
- **Why B lost:** Mixing mechanical dead-code deletions with behavioral complexity refactors makes review, bisection, and reverting regressions much harder (`risk: poor`).

### Q4: Complexity hotspot depth (Track C)

**Decision:** **B — Sweep all 67 critical health findings in a full sweep.**

| Option | ux | correct | risk | cost |
| --- | --- | --- | --- | --- |
| A: Top 6 critical hotspots only | - | good | mixed | good |
| **B: All 67 critical health findings in a full sweep** | **-** | **good** | **poor** | **mixed** |
| C: Pure logic hotspots only (`lib/*` and `stores/*`), leave React view components untouched | - | mixed | good | good |

Its weakest axis is `risk` (refactoring 67 functions across React views and domain logic can introduce subtle regressions if not batched and verified carefully), which is mitigated by the two-phase batching and verification strategy locked in Q7.
- **Why A lost:** Leaves 61 critical complexity findings in the codebase rather than clearing the critical tier completely.
- **Why C lost:** Leaves the largest React view hotspots (`TransactionsView`, `LlmSettingsTab`, `AccountsView`, etc.) untouched.

### Q5: Unused exported types in app code (Track B)

**Decision:** **A — Remove the `export` keyword from file-local types (and delete only truly unused symbols).**

| Option | ux | correct | risk | cost |
| --- | --- | --- | --- | --- |
| **A: Remove the `export` keyword from file-local types (and delete only truly unused symbols)** | **-** | **good** | **good** | **good** |
| B: Disable `unused-types` in `.fallowrc.json` and keep all prop types exported | - | mixed | good | good |

Best on every axis; it costs nothing here.
- **Why B lost:** Disabling `unused-types` blinds Fallow to genuinely dead domain types across the repo.

### Q6: Architecture boundaries (Track E)

**Decision:** **A — Standard 3-layer boundaries in `.fallowrc.json`: `lib/` cannot import `components/`, `hooks/`, `stores/`, or `app/`; `stores/` and `hooks/` cannot import `components/` or `app/`; `components/` cannot import `app/`.**

| Option | ux | correct | risk | cost |
| --- | --- | --- | --- | --- |
| **A: Standard 3-layer boundaries (`lib/` → none; `stores/` & `hooks/` → no UI/app; `components/` → no `app/`)** | **-** | **good** | **good** | **good** |
| B: Minimal core boundary (only prevent `lib/` from importing `components/` or `app/`) | - | mixed | good | good |
| C: 3-layer boundaries plus strict feature isolation between `components/*` folders | - | mixed | mixed | good |

Best on every axis; it costs nothing here.
- **Why B lost:** Leaves `stores/`, `hooks/`, and `components/` unprotected against accidental upward imports into `app/` or UI layers.
- **Why C lost:** Over-constrains legitimate cross-feature UI composition (such as account selectors inside transaction forms).

### Q7: Batching and verification for the 67-function critical complexity sweep

**Decision:** **C — Two-phase sweep: pure logic (`lib/`, `stores/`, `hooks/`) first with unit tests for extracted logic, then React UI views in feature-folder batches verified with `bun run build` + `bun run typecheck` + `bun run lint` + `bun test` + `fallow audit`.**

| Option | ux | correct | risk | cost |
| --- | --- | --- | --- | --- |
| A: Feature-folder batches with `typecheck`, `lint`, `bun test`, and `fallow audit` | - | good | mixed | good |
| B: Strictly one function per commit with `typecheck`, `lint`, and `bun test` | - | good | good | mixed |
| **C: Two-phase sweep: pure logic first with unit tests, then React UI views in feature-folder batches with `bun run build` + `typecheck` + `lint` + `bun test`** | **-** | **good** | **good** | **good** |

Best on every axis; it costs nothing here.
- **Why A lost:** Skips `bun run build` on UI batches, which can miss Next.js client/server boundary or bundling issues.
- **Why B lost:** ~67 separate commits adds high overhead without meaningfully improving safety over feature-folder batches.

## Routine choices

- **Q8 (Baselines after sweep):** Remove `fallow-baselines/dupes.json` once all 6 clone groups are eliminated (strict zero-debt duplication), and run `fallow baselines prune` on `fallow-baselines/dead-code.json` and `fallow-baselines/health.json` so only new regressions fail.

## Verified facts

- **Fallow baseline (`v3.54.0`)** after adding `**/*.test.{ts,tsx}` to `.fallowrc.json`:
  - **Dead code:** 104 total findings — 1 unused file (`components/ui/collapsible.tsx`), 5 unused dependencies (`@shadcn/react`, `cmdk`, `embla-carousel-react`, `input-otp`, `react-resizable-panels`), 3 unused value exports in app code (`components/transactions/transaction-form.tsx:TransactionTagsField`, `hooks/use-toast-timer.ts:useToastTimer`, `lib/categories.ts:DEFAULT_CATEGORY_DEFINITIONS`), 45 unused exported types in app code (mostly file-local `*Props` interfaces), and the remaining unused exports inside `components/ui/*`.
  - **Health:** 144 functions above threshold (67 critical, 35 high, 42 moderate), average maintainability 88.4. Top hotspots include `LlmSettingsTab` (cyclomatic 60, cognitive 45, 347 LOC), `TransactionsView` (cyclomatic 48, cognitive 70, 605 LOC), `lib/manual-import.ts:rows` (cyclomatic 43, cognitive 47, 112 LOC), `ReconcileAccountDialog` (cyclomatic 40, cognitive 47, 332 LOC), `ManualImportView` (cyclomatic 39, cognitive 37, 274 LOC), and `AccountsView` (cyclomatic 38, cognitive 49, 436 LOC).
  - **Duplication:** 0.71% (6 clone groups, 157 duplicated lines across 8 files): `accounts-view.tsx` (2 groups), `llm-settings-tab.tsx` (1 group), `import-json-input.tsx` / `manual-import-view.tsx` (1 group), `account-details-tab.tsx` / `account-identifiers-tab.tsx` (1 group), and `gmail-senders-tab.tsx` / `locale-settings-tab.tsx` (1 group).
  - **Architecture:** 0 circular dependencies, 0 unresolved imports.

## Risks

- **UI regressions during the 67-function critical sweep:** Refactoring large stateful React views (`TransactionsView`, `LlmSettingsTab`, `AccountsView`, `ReconcileAccountDialog`, `ManualImportView`) can subtly alter effect dependencies, focus behavior, or form state. Mitigated by doing pure logic first with unit tests, batching UI refactors by feature folder, and running `bun run build`, `bun run typecheck`, `bun run lint`, and `bun test` after every batch.
- **Superficial helper extraction:** Extracting single-use helpers solely to lower per-function complexity scores does not actually simplify control flow (and `fallow audit` detects this via `expanded_cognitive`). Refactors must genuinely simplify control flow or extract cohesive, reusable units.
- **Hidden boundary violations:** Enforcing 3-layer boundaries in `.fallowrc.json` may surface existing upward imports that need to be resolved before the boundary commit lands green.

## Deferred

- **Track A (5 unused dependencies & `components/ui/collapsible.tsx`):** Left untouched and baselined in `fallow-baselines/dead-code.json`. Reopen if bundle/install hygiene or shadcn component pruning becomes a priority.
- **77 high/moderate health findings:** Remaining non-critical complexity findings stay baselined in `fallow-baselines/health.json`. Reopen if the team wants to raise the maintainability floor after the critical sweep lands.

## Open threads

None.
