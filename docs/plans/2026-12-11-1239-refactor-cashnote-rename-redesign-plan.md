---
title: CashNote Rename and Redesign - Plan
type: refactor
date: 2026-12-11
origin: docs/rename-reposition-and-redesign-design.md
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# CashNote Rename and Redesign - Plan

## Goal Capsule

- **Objective:** One name, one persona, and one coherent visual evolution — a visitor, a new user, and an existing user booting the renamed app each meet a single consistent product instead of a split identity with silent data surprises.
- **Means:** Full-sweep rename to CashNote, fresh-start database default with a legacy-detection warning, in-place Warm Bankbook evolution core-loop-first, and a hybrid README/PRODUCT.md rewrite (KTD1, KTD2, KTD3).
- **Authority:** The origin design doc owns WHAT; where this plan's research contradicts it (the `.impeccable/design.json` mirror it missed, the Postledger → CashNote name change confirmed at the scoping synthesis), this plan governs and records the change. `CONCEPTS.md` domain terms are unchanged.
- **Execution profile:** One PR containing U1–U7 in dependency order. U8's repo-folder rename is a filesystem step outside git after the PR's code sweep. `ce-work` finishes the PR; the user owns the folder/remote rename in U8.
- **Stop conditions:** CashNote availability gate fails (U1); legacy-DB detection cannot be kept read-only and non-moving (U3); any acceptance grep outside historical docs, `.worktrees/`, and `data/` still finds legacy names at U8.

---

## Product Contract

### Summary

Rename the app to CashNote in one mechanical sweep, evolve the Warm Bankbook system on the core-loop surfaces, and replace the README and persona docs with the hybrid landing-page-plus-manual already drafted in the origin doc's Appendix A. An upgrading user's existing ledger stays reachable through `DATABASE_PATH`, and first boot warns instead of silently orphaning it.

### Problem Frame

The product currently presents two names (code and repo say PortSpenderNote, UI says Spender) with the canonical name formally undecided in `PRODUCT.md`, a 48-line README that is mostly a stale TODO list, an unordered persona, and no decided redesign direction despite a complete existing design system. Research added three sharper problems the origin doc understated: a fresh database resets far more than transactions (Gmail connection, senders and triage, settings, LLM choice); the documented `db:backup` recovery step targets the wrong file once the new code has booted even once; and token values live in three places (`app/globals.css`, `DESIGN.md` front-matter, `.impeccable/design.json`), one of which the origin inventory already missed.

### Requirements

**Identity and branding**

- R1. The canonical name is CashNote with slug `cashnote` in every layer: repo folder, npm package, Go module, database filename, UI strings, prompts, schema titles, and living docs.
- R2. The brand mark is an envelope/page monogram in the existing Ocean Slate (primary) container, replacing the lucide wallet emblem in the header.
- R3. Account-semantics uses of "wallet" are untouched: `--wallet`/`bg-wallet` tokens, the `digital_wallet` account type, and the account-card icon are domain vocabulary, not brand.

**Database continuity**

- R4. The default database path becomes `data/cashnote.db`; no existing file is moved, copied, or auto-pointed by the app.
- R5. An existing user reaches their pre-rename ledger by setting `DATABASE_PATH=data/spender.db` in `.env.local`; the README states this persistently (not shell-inline) form.
- R6. First boot against a brand-new empty database detects a legacy `data/spender.db` beside it and warns the operator, without moving or pointing at anything.
- R7. The DB-default group — Go default, `db:backup` fallback, `.env.example`, and living-doc prose — changes atomically in one commit.
- R8. The upgrade sequence is documented as stop-app → back up → upgrade → boot with the escape hatch, with the backup step explicitly pre-upgrade.

**Design evolution**

- R9. Warm Bankbook tokens, type, pill geometry, and shared light/dark color roles are evolved in place; no parallel palette or new component vocabulary.
- R10. Redesign sequencing is dashboard, then transactions, then accounts, then import/categories/settings/assistant — the core loop first, episodic surfaces after.
- R11. Any token change lands in `app/globals.css`, `DESIGN.md` front-matter, and `.impeccable/design.json` in the same commit.

**Docs and persona**

- R12. `PRODUCT.md` is the canonical persona (primary privacy-conscious self-hoster; secondary Indonesian multi-bank user), closes the undecided-name question, and keeps its impeccable schema marker.
- R13. The README is the hybrid landing page plus manual from the origin's Appendix A, adjusted for CashNote, the R5–R8 upgrade story, a rollback note, and the pipeline diagram.
- R14. Historical docs (`docs/plans/**`, `docs/solutions/**`, `docs/ideation/**`) are annotated, not rewritten; the living inventory carries the rename note and tick-off state.

### Key Decisions

- **CashNote is the canonical name** (session-settled: user-directed — chosen over Postledger during planning: the user renamed the product at the scoping synthesis). Governs R1, R2.
- **Full sweep over partial renames** (session-settled: user-directed — chosen over user-facing-only and split-namespace: one identity everywhere). Governs R1, R4, R7.
- **Fresh-start database with detection warning** (session-settled: user-directed — chosen over automatic boot move and manual documented move: no data machinery, but no silent orphaning either). Governs R4, R6, R8.
- **Evolve Warm Bankbook, core loop first** (session-settled: user-approved — chosen over full overhaul and reskin-only: token semantics already encode account meaning). Governs R9, R10, R11.
- **`PRODUCT.md` owns the persona** (session-settled: user-approved — chosen over README-canonical and duplication: one source cannot drift). Governs R12, R13.

### Key Flows

- F1. Upgrading user boots renamed code
  - **Trigger:** App updated on a machine whose live ledger is `data/spender.db` and whose `.env.local` sets no `DATABASE_PATH`.
  - **Steps:** First boot writes the new default path; detection (R6) finds the legacy file and warns; user either sets `DATABASE_PATH=data/spender.db` (R5) and reboots into the intact ledger, or continues fresh.
  - **Covered by:** R4, R5, R6, R8.
- F2. Rollback after the rename
  - **Trigger:** Operator reverts the rename code.
  - **Steps:** Schema stamps are path-agnostic, so either database file works under either code version via `DATABASE_PATH`; a `cashnote.db` that accumulated data is preserved before reverting, not orphaned by the default flip.
  - **Covered by:** R4, R8, R13.

### Success Criteria

- Zero legacy-name hits in live paths (R1 grep scope excludes `.worktrees/`, `data/`, and the historical patterns in R14: `docs/plans/**`, `docs/solutions/**`, `docs/ideation/**`).
- Boot matrix passes: fresh `cashnote.db` boots and warns when legacy file present, stays silent when absent, and legacy file boots unchanged via `DATABASE_PATH` (R4–R6).
- `db:backup` targets the active database under both the new default and an explicit `DATABASE_PATH` (R7).
- Same-screen light/dark comparison shows identical color roles on every redesigned surface (R9, R11).

### Scope Boundaries

- No automatic or documented manual database migration tooling (F1's escape hatch is the whole migration story).
- No new browser/e2e harness and no component-render test infrastructure.
- No screenshot capture in this plan; README screenshot slots are specified for after the redesign phases land.
- No Go module, route, schema, or domain-behavior changes beyond the mechanical rename and R6.
- Fixture filenames in Go tests and the internal benchmark env knob follow the sweep convention (Assumptions); historical docs are annotated, not rewritten (R14).

#### Deferred to Follow-Up Work

- Screenshot capture and README screenshot embedding, after U5–U6 land.
- GitHub remote rename mechanics and contributor re-pointing note, owned in U8 if the remote is renamed.
- Disposition home for the old README's unfinished TODO items (merge suggestions, scheduled transactions, customizable tracking cycle, fair per-sender batching) — explicitly not carried into the new README.

### Open Questions

- None blocking. CashNote availability is a U1 gate with a stop condition, not an open question: a collision reopens the name before any sweep code lands.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Mechanical full sweep in dependency order.** Rename the Go module and all 155 `portspendernote/` import lines (87 files) as one mechanical pass, then `go mod tidy -e`, scoped tests, and type regeneration; generated TS types are expected byte-identical and proven with `check:types`, not assumed (session-settled: user-directed — chosen over user-facing-only and split-namespace: one identity everywhere). Governs R1.
- KTD2. **DB default group is atomic; fresh start plus read-only legacy detection.** Change `internal/db/db.go` default, `package.json` `db:backup` fallback, `.env.example`, and interim living-doc prose in one commit; boot warns when a legacy-shaped file sits beside a newly created empty database, and never moves or points at it (session-settled: user-directed — chosen over automatic boot move and manual documented move: no data machinery, but no silent orphaning). Governs R4, R5, R6, R7, R8.
- KTD3. **Evolve tokens in place; three-file token rule.** Density and hierarchy work edits token values, `@theme` mappings, and primitive internals while keeping class contracts, and every token commit touches `app/globals.css`, `DESIGN.md`, and `.impeccable/design.json` together (session-settled: user-approved — chosen over full overhaul and reskin-only: token semantics already encode account meaning). Governs R9, R10, R11.
- KTD4. **Verification without new harness.** Proof is scoped Go verification (never bare `./...`), existing TS logic tests, typecheck, fallow agent gate, dual-boot matrix, and a per-surface light/dark same-screen manual checklist; the only new test is an assertion on the assistant prompt brand line. Governs R6, R9, R13.

### High-Level Technical Design

Sequencing is the design: the name gate precedes the mechanical sweep, the sweep precedes brand and docs, and the database group lands atomically inside it.

```mermaid
flowchart TB
    A["U1: CashNote availability gate + worktree freeze"] --> B["U2: Go module + package sweep"]
    B --> C["U3: DB-default group (atomic) + legacy detection"]
    C --> D["U4: Brand mark, UI strings, favicon"]
    D --> E["U5: Redesign core loop (dashboard, transactions)"]
    E --> F["U6: Redesign accounts + episodic surfaces"]
    F --> G["U7: PRODUCT/DESIGN/README rewrite + diagram"]
    G --> H["U8: Folder rename (outside git) + final verification"]
```

Boot behavior after the rename (R6) is a detection branch, never a data operation:

```mermaid
flowchart TB
    A["OpenDatabase resolves path"] --> B{"DATABASE_PATH set?"}
    B -->|"yes"| C["Open that file unchanged"]
    B -->|"no"| D["Open data/cashnote.db (create + migrate if new)"]
    D --> E{"Newly created AND legacy spender.db exists beside it?"}
    E -->|"yes"| F["Warn once: name both files + DATABASE_PATH fix; move nothing"]
    E -->|"no"| G["Boot normally, no warning"]
```

### Assumptions

- Go test-fixture temp filenames and the internal-only benchmark env knob are renamed to the cashnote forms; the old knob name is noted in the inventory so existing scripts can adapt. This is cosmetic and reversible.
- The two stale worktrees are frozen and excluded from all sweep greps; resurrecting either branch later rebases onto the renamed tree and adopts `cashnote/` imports.
- `bun.lock` is regenerated by the `bun install` that follows the package rename and committed with U2.
- The GitHub remote, if renamed, redirects existing clones; the folder rename in U8 is a local filesystem step the user performs after the sweep merges.

### Sequencing

U1 gates everything. U2 before U3/U4 (module identity compiles before strings change). U3's atomic group must not split across commits. U5–U6 require U4's brand primitives. U7's README upgrade note describes the post-U3 world, so it lands after U3. U8 is last and outside the PR's diff.

---

## Implementation Units

### U1. Availability gate and sweep preparation

- **Goal:** Prove CashNote is usable and freeze the conditions that could resurrect legacy names.
- **Requirements:** R1.
- **Dependencies:** None.
- **Files:** `docs/cashnote-rename-and-redesign-inventory.md` (created by renaming the Postledger inventory file and updating its contents), `.worktrees/monthly-dashboard-summary`, `.worktrees/tag-filtered-transactions` (freeze only, no edits).
- **Approach:**
  1. Check CashNote availability on npm, GitHub, and domain registrars; record evidence in the inventory.
  2. Rename the living inventory file from its Postledger name and add a supersession note pointing at the grill doc, whose Postledger decision this plan supersedes.
  3. Record the freeze disposition for both stale worktrees in the inventory.
- **Test scenarios:** Test expectation: none -- this is a verification gate; the evidence recorded in the inventory is the proof.
- **Verification:** Availability evidence present in inventory; if any check collides, stop before U2 and reopen the name decision.

### U2. Go module and package sweep

- **Goal:** The module path, imports, and package name are `cashnote`, the build proves it, and no legacy module name remains.
- **Requirements:** R1; KTD1.
- **Dependencies:** U1.
- **Files:** `go.mod`, `go.sum`, all `*.go` under `app/api/`, `internal/`, `cmd/gen-ts-types/`, `package.json`, `bun.lock`, `lib/api/types.generated.ts` (regenerated).
- **Approach:**
  1. Mechanically replace `portspendernote/` → `cashnote/` across Go sources and the module line.
  2. Set `package.json` name to `cashnote`; run the install step that refreshes `bun.lock`.
  3. Run `go mod tidy -e` (bracketed `app/api/**/[id]/` dirs make bare tidy abort; expected bracket-path stderr is not failure).
  4. Regenerate TS types and gate with the check script; commit the generated file only if it differs.
- **Execution note:** Prefer scoped verification over runtime probing — this unit is mechanical, and install/build gates are the right first proof.
- **Patterns to follow:** `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md` (per-file vet, scoped test packages, build as the goRoutes compile gate).
- **Test scenarios:**
  - Happy path: after the sweep, `internal/` and `cmd/` Go tests pass and the Next build compiles every route handler.
  - Edge case: bracketed `[id]` route directories produce expected stderr during tidy but tidy exits 0 and writes correct module files.
  - Error path: if tidy exits non-zero or the type check reports drift, the sweep is incomplete — fix imports rather than widening scope.
- **Verification:** Scoped Go tests and per-file vet pass, type check is clean (generated file unchanged or committed regenerated), no `portspendernote` hits in Go sources.

### U3. Database default group and legacy detection

- **Goal:** New installs default to `data/cashnote.db`, backups follow the active path, and upgraders are warned instead of silently orphaned.
- **Requirements:** R4, R5, R6, R7, R8; KTD2.
- **Dependencies:** U2.
- **Files:** `internal/db/db.go`, `internal/db/db_test.go`, `package.json`, `.env.example`, `README.md` (interim prose only), `PRODUCT.md` (interim prose only).
- **Approach:**
  1. Change the single default literal in `openSingletonDB` and the `db:backup` fallback and `.env.example` in the same commit; update the two interim prose mentions so no doc describes a default that does not exist.
  2. On the create-new-database path only, check for a legacy `data/spender.db` beside the new file and emit one warning naming both files and the `DATABASE_PATH` fix; never move, copy, or auto-point.
  3. Add boot-path tests for the detection branch (legacy present/absent, env override set).
  4. Rename test-fixture temp filenames to the cashnote forms.
- **Patterns to follow:** `internal/db/db.go` existing operator-message style for jeopardy at boot; `docs/solutions/database-issues/sqlite-migration-squash-baseline-restamp.md` (path-derived lock/WAL sidecars, stamp-keyed guards — no other code changes needed).
- **Test scenarios:**
  - Happy path: with no legacy file present, first boot creates `data/cashnote.db`, migrates, and emits no warning.
  - Edge case: legacy `data/spender.db` present and no `DATABASE_PATH` — boot warns once, names both files, and leaves the legacy file byte-untouched.
  - Edge case: `DATABASE_PATH=data/spender.db` set — boot opens the legacy ledger (migrations are path-agnostic) and emits no detection warning.
  - Error path: `db:backup` run under the new default backs up `cashnote.db`, and under an explicit `DATABASE_PATH` backs up that file — never the other one.
- **Verification:** The four-site grep for the old default is clean in live paths; boot matrix (fresh, legacy-beside, escape-hatch) behaves as above; no scenario creates, moves, or deletes a legacy file.

### U4. Brand mark, UI strings, and favicon

- **Goal:** Every user-visible surface says CashNote and shows the new monogram.
- **Requirements:** R1, R2, R3; KTD3.
- **Dependencies:** U2, U3.
- **Files:** `components/app-shell.tsx`, `app/layout.tsx`, `app/favicon.ico`, `components/settings/gmail-connection-card.tsx`, `lib/assistant/chat-helpers.ts`, `lib/assistant/chat-helpers.test.ts`, `DESIGN.md` (name and brand-mark prose), `.impeccable/design.json`.
- **Approach:**
  1. Add an inline SVG monogram component (envelope/page hybrid) and render it in the existing primary container in the shell, replacing the lucide wallet import at that one call site.
  2. Update the wordmark, page title, Gmail-card sentence (reworded, not just swapped), and the assistant system-prompt brand line; add the prompt assertion test.
  3. Regenerate the multi-size `app/favicon.ico` from the monogram artwork; follow the installed Next.js version's icon file-convention docs.
  4. Update `DESIGN.md` name/brand-mark prose and sync the `.impeccable/design.json` mirror in the same commit.
- **Patterns to follow:** `DESIGN.md` soft pill and semantic-token rules; account-card `WalletIcon` usage stays exactly as is (R3).
- **Test scenarios:**
  - Happy path: assistant prompt test asserts the CashNote brand line.
  - Edge case: account surfaces still show wallet iconography for `digital_wallet` accounts after the shell emblem changes.
  - Error path: a grep for the old wordmark in `app/`, `components/`, `lib/` returns zero hits; historical-docs hits live under `docs/**` and are outside this grep's live-path scope.
- **Verification:** Shell renders the monogram in light and dark; favicon serves the new mark; R3 regression grep clean.

### U5. Redesign phase 1 — dashboard and transactions

- **Goal:** The daily core loop gains density and hierarchy improvements on evolved Warm Bankbook tokens.
- **Requirements:** R9, R10, R11; KTD3, KTD4.
- **Dependencies:** U4.
- **Files:** `app/globals.css`, `DESIGN.md`, `.impeccable/design.json`, `components/dashboard/dashboard-view.tsx`, `components/dashboard/monthly-summary.tsx`, `components/dashboard/dashboard-charts.tsx`, `components/dashboard/breakdown-panels.tsx`, `components/dashboard/daily-average-strip.tsx`, `components/transactions/transactions-view.tsx`, `components/transactions/transaction-list.tsx`, `components/transactions/transaction-row.tsx`, `components/transactions/transaction-list-filters.tsx`.
- **Approach:**
  1. Evolve token values and dashboard/transaction CSS quirks in place; keep primitive class contracts (`rounded-4xl` controls, card ring/rhythm, semantic tokens only).
  2. Keep every new or modified TS/React function at cyclomatic complexity ≤ 4 — extract pure helpers instead of adding fallow suppressions.
  3. Land the per-surface manual QA checklist (populated, empty, dense, dialog/drawer states × light/dark, same-screen compare) in the inventory before judging the phase done.
- **Patterns to follow:** `components/ui/` primitives; `docs/solutions/design-patterns/shared-light-dark-color-roles.md` (identical roles per mode, dark accents via `color-mix` into `--card`).
- **Test scenarios:**
  - Happy path: existing dashboard/transactions logic tests still pass unchanged.
  - Edge case: empty-cycle dashboard and empty-filter transactions render the same generic empty states in both modes.
  - Error path: a dark-mode same-screen compare catches any wallet/credit tint or summary-role drift before merge; contrast-only checks do not count.
- **Verification:** Typecheck, logic tests, and fallow agent gate clean; light/dark checklist signed off in the inventory; token commits touch all three token files.

### U6. Redesign phase 2 — accounts and episodic surfaces

- **Goal:** Accounts (provisional confirm/merge, reconciliation) and the remaining surfaces inherit the evolved system.
- **Requirements:** R9, R10, R11; KTD3, KTD4.
- **Dependencies:** U5.
- **Files:** `app/globals.css`, `DESIGN.md`, `.impeccable/design.json`, `components/accounts/accounts-view.tsx`, `components/accounts/account-card.tsx`, `components/import/`, `components/categories/`, `components/settings/settings-view.tsx`, `components/assistant/`.
- **Approach:**
  1. Apply the phase-1 token and primitive contracts to accounts first (provisional/reconcile flows are core-loop), then import, categories, settings, and assistant.
  2. Reconcile dialogs and merge flows keep their existing behavior — this unit changes presentation and density, not domain logic.
  3. Extend the manual QA checklist per surface and close it before the unit is done.
- **Test scenarios:**
  - Happy path: provisional-account confirm/merge and reconciliation flows behave identically to pre-redesign.
  - Edge case: credit-card billing-cycle and reconciliation-anchor states render correctly in dark mode with apricot tints intact.
  - Error path: settings Save/discards and import preview errors still surface through the same inline patterns in both modes.
- **Verification:** Same gates as U5; all seven surfaces pass their light/dark checklist rows.

### U7. Living docs rewrite and README swap-in

- **Goal:** `PRODUCT.md`, `DESIGN.md`, and the README tell one CashNote story with the confirmed upgrade and rollback instructions.
- **Requirements:** R5, R8, R12, R13, R14; KTD2, KTD4.
- **Dependencies:** U3, U4, U6.
- **Files:** `README.md`, `PRODUCT.md`, `DESIGN.md`, `docs/cashnote-rename-and-redesign-inventory.md`, `docs/rename-reposition-and-redesign-design.md` (supersession note only).
- **Approach:**
  1. Replace `README.md` with the origin Appendix A text adjusted for CashNote: `.env.local` escape-hatch form, pre-upgrade backup sequence (R8), what a fresh database resets (Gmail, senders, settings, LLM choice), a short rollback subsection (F2), `sqlite3` in prerequisites, and the pipeline diagram committed as an asset with screenshot slots reserved, not filled.
  2. Rewrite `PRODUCT.md` persona sections (canonical here per R12), close the undecided-name question, keep the impeccable schema marker.
  3. Finalize `DESIGN.md` name/mark prose if U5–U6 token work left anything stale.
  4. Tick off the inventory; add the supersession note to the grill doc recording CashNote replacing Postledger.
- **Patterns to follow:** Relative Markdown links between living docs; `CONCEPTS.md` needs no edit (zero brand hits).
- **Test scenarios:**
  - Happy path: every relative link in the new README resolves to an existing file (manual one-off check; no docs gate exists).
  - Edge case: README upgrade note read after a first boot still cannot instruct a post-boot `db:backup` as recovery — the sequence text prevents it.
  - Error path: a feature claim in the README that a live surface does not support is removed rather than shipped.
- **Verification:** Link check clean; inventory fully ticked except U8 items; grill doc carries the supersession note.

### U8. Folder rename and final verification

- **Goal:** The workspace itself is CashNote and the whole sweep verifies clean in one pass.
- **Requirements:** R1, R14; KTD4.
- **Dependencies:** U7 (code sweep complete; folder step is outside git).
- **Files:** Repository folder `spender-note-local` → `cashnote` (filesystem only), `docs/cashnote-rename-and-redesign-inventory.md` (final tick-off).
- **Approach:**
  1. After the PR merges, rename the local folder; re-open editor/session tooling against the new path and refresh absolute-path configs.
  2. If the GitHub remote is renamed, record the redirect expectation and the contributor re-pointing note in the inventory (three lines: re-point folder, re-open tooling, reinstall refreshes the lockfile name).
  3. Run the scoped acceptance greps (live paths only), the full verification contract, and confirm stale worktrees remain excluded.
- **Test scenarios:** Test expectation: none -- filesystem rename and final gate run; the Verification Contract is the proof.
- **Verification:** All Definition of Done checks pass from the renamed folder; live-path greps return zero legacy hits.

---

## Verification Contract

| Gate | Command or check | Proves |
|---|---|---|
| Go module | `go mod tidy -e`; `go test -count=1 ./internal/... ./cmd/...`; per-file `go vet` on `route.go` files | U2 sweep compiles under goRoutes constraints |
| Generated types | `bun run generate:types` then `bun run check:types` | `lib/api/types.generated.ts` unchanged or regenerated (KTD1) |
| TS quality | `bun run typecheck`; `bun test` | No type or logic regressions |
| Full compile | `bun run build` | goRoutes handlers compile against the renamed module |
| Fallow | `bunx fallow audit --format json --quiet --explain --gate-marker agent` before commits and shipping | No new fail findings; new functions CC ≤ 4 |
| Boot matrix | Fresh boot; legacy-beside boot; `DATABASE_PATH=data/spender.db` boot; `db:backup` under default and override | R4–R7 (KTD2) |
| Acceptance greps | Legacy-name and old-default greps scoped to live paths | R1, R7 zero-hit criteria |
| Manual QA | Per-surface populated/empty/dialog states × light/dark, same-screen compare | R9, R11 (no browser harness exists) |

Never use bare `go test ./...` or bare `go mod tidy` — the 14 bracketed `app/api/**/[id]/` directories abort both (see `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md`).

## Definition of Done

- U1 availability evidence recorded, or the name decision formally reopened before any sweep code.
- Live-path greps for `PortSpenderNote`, `portspendernote`, the old DB default, and standalone `Spender` brand strings return zero hits outside the R14 historical patterns (`docs/plans/**`, `docs/solutions/**`, `docs/ideation/**`), `.worktrees/`, and `data/`.
- Boot matrix and `db:backup` targeting behave per R4–R7; no legacy file is created, moved, copied, or deleted by any unit.
- All seven surfaces pass their light/dark manual checklist rows; token changes exist in all three token files or none.
- README, `PRODUCT.md`, and `DESIGN.md` agree on name, persona, and database story; inventory is ticked off; grill doc carries the CashNote supersession note.
- No abandoned-attempt code, dead components, or leftover rename scaffolding remains in the diff; fallow reports no new failures.

## Risks & Dependencies

- **Silent-orphan on upgrade (highest):** mitigated by R6 detection plus R8 sequencing, but a user who never sees the warning and keeps syncing into the fresh database creates a divergent second ledger with no merge path (manual import is JSON-only). The warning is a mitigation, not a guarantee.
- **Rollback mirror-orphan:** reverting code after accumulating data in `cashnote.db` re-orphans that data by default; F2's documented `DATABASE_PATH` pairing is the only protection (R13).
- **Name collision:** CashNote availability is unverified until U1; a late collision after U2 means renaming the sweep itself.
- **Fallow gate on a wide diff:** the sweep touches 87+ Go files and the shell; `gate=new-only` means inherited findings on touched files do not block, but new findings in the monogram component or redesign helpers do.
- **Token mirror drift:** addressed structurally by R11; the mirror has already drifted once.

## Sources & Research

- Origin and decision record: `docs/rename-reposition-and-redesign-design.md` (Appendix A is the README source text, adapted in U7).
- DB hazards and boot refusal: `docs/solutions/database-issues/sqlite-migration-squash-baseline-restamp.md`, `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md`.
- Module-rename verification: `docs/solutions/workflow-issues/nextjs-goroutes-bracket-dirs-break-go-test-and-vet.md`.
- Token parity: `docs/solutions/design-patterns/shared-light-dark-color-roles.md`.
- Fallow complexity gate: `docs/solutions/workflow-issues/fallow-estimated-crap-flags-cc5-without-coverage.md`.
- Codebase touchpoints verified by research: `go.mod`, `package.json`, `internal/db/db.go`, `components/app-shell.tsx`, `app/layout.tsx`, `lib/assistant/chat-helpers.ts`, `app/globals.css`, `components/ui/`, `.impeccable/design.json`, `countries/country.schema.json`.

## Deferred / Open Questions

Review items left for the author; they do not block implementation unless the author promotes them.

### From 2026-12-11 review

- **Schema titles and countries README unowned by sweep** — U2 Go module and package sweep (P1, coherence + feasibility, confidence 100)

  The sweep can complete and then fail the final grep, because the country schema title/host and the countries README are live legacy-name files assigned to no unit.

  Change: Add `countries/country.schema.json` and `countries/README.md` to U2's Files and mechanical-sweep step.

- **Legacy warning fires only on first boot** — U3 Database default group and legacy detection (P1, scope-guardian + adversarial, confidence 75)

  A user who misses the single first-boot warning can keep syncing into the fresh database and create a divergent second ledger with no merge path.

  Change: Fire the warning on every boot that opens the default path with the legacy file present beside it, not only on database creation.

- **Redesign phases lack per-surface hierarchy targets** — U5/U6 (P1, design-lens, confidence 75)

  Implementers will guess what density and hierarchy improvements mean per surface, so the light/dark checklist can pass while the redesign delivers nothing verifiable.

  Change: Add per-surface first/second/third content priorities and intended density changes for dashboard, transactions, and accounts before token edits.

- **Warning surface and test seam undefined** — U3 (P1, feasibility; channel question also raised by design-lens, confidence 75)

  The database package has no logging or user-facing surface and its path resolution sits behind a once-guarded singleton, so the implementer must invent both the warning channel and a testable seam mid-unit; a subprocess log line may never reach the browser operator.

  Change: Name the warning channel the upgrading user actually sees and the extracted detection seam its tests exercise.

- **Brand mark glyph and accessibility unspecified** — U4 (P2, design-lens, confidence 75)

  The envelope/page hybrid at header and favicon sizes can become illegible or read as a mail icon, and its accessible treatment is unspecified.

  Change: Specify decorative treatment with the adjacent wordmark naming the link, the existing header container and favicon sizes, both-mode colors, and a 16px legibility check.

- **Manual QA checklist omits loading and error states** — U5/U6 and Verification Contract (P2, design-lens, confidence 75)

  Redesigned spacing can break loading skeletons and error rendering, and neither state is checked.

  Change: Add loading-skeleton and query-error rows for every redesigned surface in both modes.

- **No responsive or keyboard verification for redesign** — U5 and Verification Contract (P2, design-lens, confidence 75)

  Density changes can break narrow-viewport layouts and focus/nativation treatment with no checklist row to catch it.

  Change: Add narrow-viewport rows below the transaction-tabs breakpoint and small-screen header layout, plus a keyboard focus and current-page row.

- **U8 inventory tick-off has no commit vehicle** — U8 (P2, coherence + feasibility, confidence 75)

  The folder rename is filesystem-only, but the final inventory tick-off edits a tracked file with no branch or commit assigned to land it.

  Change: State that the tick-off lands as a small follow-up commit after the folder rename, and name who makes it.

- **Folder rename breaks frozen worktree registrations** — U8 (P2, adversarial, confidence 100)

  Both frozen worktrees carry absolute-path registrations that the parent-folder rename silently breaks.

  Change: After the folder rename, repair both worktree registrations and verify both paths list clean.

- **Availability gate checks unused namespaces** — U1 (P2, scope-guardian, confidence 75)

  The package is private and no unit registers a domain, so an npm or domain collision could stop the rename over namespaces the plan never publishes to.

  Change: Limit U1 to the GitHub owner/repo collision check and drop npm and domain checks.

- **Complexity cap expands presentation redesign into refactoring** — U5 (P3, scope-guardian, confidence 75)

  Applying the complexity cap to every modified function forces helper extraction from pre-existing functions during a presentation-only pass.

  Change: Limit the cap mandate to newly created functions; presentation-only touches keep inherited complexity under the new-only gate.

- **Grill doc named but never tied to origin path** — U1/U7 (P3, coherence, confidence 75)

  Readers searching for a grill doc will not find one under that name; the file is the origin path.

  Change: Name `docs/rename-reposition-and-redesign-design.md` at first mention and in U7 and the Definition of Done.
