---
title: "Codebase Slimming Sweep - Plan"
type: refactor
date: 2026-12-11
topic: codebase-slimming-sweep
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

## Goal Capsule

- **Objective:** A leaner tracked codebase — one baseline migration set carrying the current schema and live data, no proven-dead code or dependencies, and no markdown files sitting directly under `docs/`.
- **Means:** A three-phase sweep (migrations, dead code, docs), each phase independently shippable and revertable (KTD3).
- **Product authority:** Documentation and code conventions in `AGENTS.md`, `CONCEPTS.md`, and `docs/solutions/` remain authoritative and unchanged in substance.
- **Execution profile:** One PR, three commits in phase order: migrations (baseline files, test updates, live-DB re-stamp), dead code, docs.
- **Stop conditions:** Any schema-equivalence or row-count mismatch in U2 halts the sweep for investigation (R2, AE2); any AE3 hit keeps the candidate item and escalates it.
- **Open blockers:** None.

## Product Contract

### Summary

Squash the four versioned migrations into a feature-split baseline set without losing the live database's data, delete only the code and dependencies tooling proves dead, and remove every root-level `docs/*.md` file after its related plan in `docs/plans/` is confirmed to hold its content.

### Problem Frame

The tracked repo is already lean by the usual measures: 444 tracked files, Fallow dead-code at 0 gated issues, no duplication, maintainability 90.7. The carrying cost sits elsewhere. Every future schema change must append to a four-step migration chain, and two of those steps exist only as history. Nine design documents sit directly in `docs/` duplicating the dated plans that superseded them in `docs/plans/`. Five dependencies and one component file are known-dead but kept alive by baseline entries nobody removed. The 3.8 GB on disk is untracked build output (`.next/`, `node_modules/`), which regenerates and is not part of this problem.

### Key Decisions

- **One sweep, three phases** — milestones ship in sequence (migrations, dead code, docs) so any phase can be reverted alone. (session-settled: user-directed — chosen over a single-area cleanup (migrations-only, code-only, or docs-only): all three costs are one "slimmer codebase" outcome and each phase validates independently) Governs R1, R6, R8.
- **Data survives the squash in place** — the live database keeps its rows; its version stamp is updated to the final baseline version after schema equivalence is proven, with a fresh verified checkpointed copy as the rollback artifact (U2 makes it; the user's earlier dump is retained only as an extra copy). (session-settled: user-directed — chosen over dump→recreate→restore and over resetting the database: the file never moves, and equivalence checks replace restore verification) Governs R1–R4.
- **Root docs move into their plans, then go** — no `docs/*.md` file remains directly under `docs/`; a root doc is deleted only after a related plan exists and holds any content unique to it. (session-settled: user-approved — proposed by the user, integrated, and confirmed in synthesis: the plans are the surviving record, so duplication at the root is pure carrying cost) Governs R8, R9.
- **Proven-dead only** — deletions require tool evidence (Fallow baseline entries, traces, grep), not judgment calls about usefulness. (session-settled: user-directed — chosen over also splitting large functions or cutting features: those grow or change the product instead of slimming it) Governs R5, R6.

### Requirements

**Migrations and data**

- R1. The four migrations (`000001`–`000004`) are replaced by a baseline set split into one file per feature area as sequential versions, reproducing the current final schema; the old files are removed.
- R2. The live database at `data/spender.db` keeps its data in place: with the app stopped, its `schema_migrations` stamp is set to the final baseline version, after equivalence with a fresh baseline database is proven (semantic schema comparison, integrity and foreign-key checks, seeded-table counts fresh-versus-live before stamping, and all-table live counts pre-stamp versus post-stamp).
- R3. A fresh database migrates cleanly through the baseline set and the application boots against it.
- R4. The test suite passes against the baseline set, with no surviving assertion of the old four-step chain (version-4 stamp, v4→v1 down-step).

**Dead code and dependencies**

- R5. Only proven-dead items are removed: the five baselined unused dependencies (`@shadcn/react`, `cmdk`, `embla-carousel-react`, `input-otp`, `react-resizable-panels`) and the baselined unused file `components/ui/collapsible.tsx`, each re-verified unreachable immediately before removal.
- R6. No behavior changes, no feature cuts, and no large-function splits: removals are limited to items with no remaining references, and their Fallow baseline entries are removed with them.

**Documentation**

- R7. No markdown file remains directly under `docs/` (`docs/*.md`) when the sweep finishes.
- R8. Each of the nine root docs is removed only after a related plan in `docs/plans/` is confirmed to exist and to capture any content unique to the root doc; unique content is merged into that plan before deletion, never silently dropped. (see Sources for the mapping)
- R9. `docs/plans/`, `docs/solutions/`, `docs/optimize/`, and `docs/ideation/` contents stay in place; existing plans are edited only to absorb root-doc content per R8 and to retire references to deleted root docs.

### Key Flows

- F1. Migration squash with in-place re-stamp
  - **Trigger:** Starting the migrations phase with a live `data/spender.db`.
  - **Steps:** Stop the app, checkpoint WAL, and take a verified rollback copy; author the feature-split baseline from the final live schema; build a fresh database from the baseline and compare it semantically against the live file (pragma inventories, integrity, foreign keys, seeded content, counts); set the live stamp to the final baseline version.
  - **Outcome:** A live database stamped at the final baseline version over an identical schema, or the phase stops for investigation rather than stamping a drifted schema (per R2).
  - **Covers R1, R2, R3.**

- F2. Root-doc removal gate
  - **Trigger:** Considering deletion of one `docs/*.md` file.
  - **Steps:** Locate the related plan in `docs/plans/`; diff the root doc against it; merge any unique content into the plan; retire the plan's `origin:`/`Authority:` references to the root doc.
  - **Outcome:** The root doc is deleted only when the plan holds everything the root doc uniquely said; otherwise the root doc stays until the gap is closed.
  - **Covers R7, R8.**

### Acceptance Examples

- AE1. **Covers R2.** Given a freshly built baseline database, when its schema is compared semantically with the live file's (pragma table/foreign-key/index inventories and normalized trigger SQL), then object names, column order, and the 18 index definitions match exactly, and the migration-seeded categories match by full row content.
- AE2. **Covers R2.** Given any equivalence check (schema inventory, `integrity_check`, `foreign_key_check`, per-table row counts) differs between fresh and live, when verification runs, then the migrations phase halts on that mismatch instead of re-stamping.
- AE3. **Covers R5.** Given a baselined dependency or file still has a live reference found during pre-removal verification, when the removal step runs, then the item is kept and escalated rather than deleted.
- AE4. **Covers R8.** Given a root doc contains a decision or constraint absent from its related plan, when the docs phase processes it, then that content lands in the plan before the root doc is deleted.

### Success Criteria

- `bun test`, `go test ./...`, `bun run typecheck`, and `bun run lint` (eslint plus Fallow audit) all pass.
- The live database opens on the final baseline stamp with integrity and foreign-key checks clean, and a fresh database boots through the baseline set per R3.
- No markdown file remains directly under `docs/`, and the five dependencies plus `components/ui/collapsible.tsx` are gone with their baseline entries.
- Tracked file count drops from 444, with the reduction attributable to the migration squash, the six dead-code removals, and the nine root docs.

### Scope Boundaries

- No splitting of the 106 large functions or other complexity work — restructuring is a separate goal from slimming.
- No feature cuts judged on product value; only unreachable code goes.
- `docs/solutions/` (22 lesson files referenced by `AGENTS.md`) is untouched, as are top-level `CONCEPTS.md`, `DESIGN.md`, and `PRODUCT.md`.
- Untracked disk state is out of scope: `.next/`, `node_modules/`, the two extra worktrees under `.worktrees/`, and their `optimize/*` branches are not touched by this sweep.

#### Deferred to Follow-Up Work

- Capturing the docs-deletion process as a `docs/solutions/` learning after the sweep lands (learnings research found no prior entry covering it).
- Worktree/branch cleanup and `.next/` disk reclamation, if still wanted after the tracked sweep.

### Dependencies / Assumptions

- Assumes the baseline set can be made schema-identical to the result of applying `000001`–`000004` in order; F1's equivalence checks, not this assumption, are the safeguard.
- Assumes the five baselined dependencies and `components/ui/collapsible.tsx` remain unreferenced at execution time; AE3 covers the check.
- Assumes each root doc's surviving plan is the mapping in Sources; F2's diff is the safeguard when a mapping is wrong.
- Assumes the user's pre-squash dump of `data/spender.db` exists and is intact; it is kept as an extra copy, but U2 makes and verifies its own checkpointed rollback copy rather than relying on it (no usable version-4 dump exists in `data/` today — the dump-shaped files there are stamped v7/v8).

### Outstanding Questions

**Resolve Before Planning**

- None.

**Deferred to Planning**

- Resolved in Planning Contract: baseline file boundaries and version numbering (KTD1), re-stamp procedure (KTD2).
- Per root doc, which plan absorbs any unique content (the mapping in Sources is the starting point, F2 verifies it) — executed in U5.

### Sources / Research

Verified against the repo on 2026-12-11 (Fallow 3.56.0, commit `f306db1`):

- `git ls-files` → 444 tracked files; migrations are 8 files / 558 lines under `internal/db/migrations/` (`000001`–`000004` up/down pairs).
- `internal/db/db.go:24-25` embeds `migrations/*.sql`; `internal/db/db.go:228` defaults the database path to `data/spender.db` (untracked, `.gitignore:43`); `data/spender.db` verified at `schema_migrations` version 4, `dirty=false`, WAL mode.
- `fallow-baselines/dead-code.json` baselines exactly the five dependencies in R5 and the unused file `components/ui/collapsible.tsx`; `bunx fallow dead-code` reports 0 gated issues and `bunx fallow dupes` reports no duplication. Import/CSS/`components.json` greps for all six items return zero live hits; `cn` and `@base-ui/react` are live and untouched.
- `internal/db/db_test.go:42-47` asserts `schema_migrations` version 4; `internal/db/db_test.go:340-514` is the v1→v4 merchant-rebuild and `Steps(-3)` down test — both are the old-chain assertions R4 retires. The version-8 rejection test (`db_test.go:123-145`) stays valid.
- `docs/solutions/database-issues/sqlite-table-rebuild-begin-immediate-goroutes.md` forbids piping rebuild SQL via the `sqlite3` CLI against a populated FK-ON database; `docs/solutions/database-issues/sqlite-covering-indexes-and-query-plan-guards.md` fixes the final index set at 18 (7 on `transactions`, trailing key columns, no `INCLUDE` on bundled SQLite 3.41.2).
- `docs/solutions/` holds 22 lesson files, referenced from `AGENTS.md:21`; `docs/plans/` holds 41 dated plans.

Root-doc to related-plan mapping (R8 starting point; every root doc has at least one related plan):

| Root doc (`docs/`) | Related plan(s) (`docs/plans/`) |
|---|---|
| `assistant-refactor-design.md` | `2026-12-08-1826-refactor-assistant-tanstack-ai-plan.md` |
| `local-llm-assistant-design.md` | `2026-12-08-1433-feat-local-llm-financial-assistant-plan.md`, `2026-11-23-0047-feat-local-llm-server-pipelined-sync-plan.md` |
| `local-llm-assistant-improvements-design.md` | `2026-12-10-0053-feat-local-llm-assistant-improvements-plan.md` |
| `daily-average-spending-design.md` | `2026-12-08-1028-feat-daily-average-spending-plan.md` |
| `daily-average-spending-chart-design.md` | `2026-12-08-1116-feat-daily-average-spending-chart-plan.md` |
| `daily-average-multi-line-design.md` | `2026-12-09-0947-feat-daily-average-multi-line-chart-plan.md` |
| `fallow-codebase-improvement-design.md` | `2026-12-08-0817-refactor-fallow-codebase-improvement-plan.md` |
| `fallow-large-files-design.md` | `2026-12-08-0855-refactor-split-large-files-plan.md` |
| `fallow-complexity-hotspots-design.md` | `2026-12-08-1315-refactor-fallow-complexity-hotspots-plan.md` |

Product Contract preservation: changed: R1, R2, R9, F1 — dump→recreate→restore replaced by in-place re-stamp, single baseline replaced by feature-split sequential versions, and R9 extended to retiring `origin:`/`Authority:` references; all confirmed with the user in the ce-plan scoping synthesis. All other Product Contract content unchanged.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Baseline authored fresh from the final live schema, split by feature as sequential versions.** Pure concatenation of `000001`–`000004` ups does not work: `000002` rebuilds `transactions` twice with a `merchant`→`remark` backfill, `000003` appends `llm_assistant_model` last via ALTER, `000004` creates then drops indexes — all populated-DB transforms. Each baseline file takes DDL verbatim from the last writer of its objects (final `transactions` shape from `000002`, `app_settings` plus trailing `llm_assistant_model` from `000003`, the other 15 tables from `000001`, assistant tables from `000003`, the 18 final indexes with `000004`'s three dropped indexes absent, the 13-category seed retained). Files are numbered sequentially 000001 through 000005 by feature area (exact boundaries in U1) and ship up-only: no down files, since no production code runs down-migrations and a per-feature teardown path would double the files this sweep exists to remove. Physical column order matches live, so positional tooling stays valid. (session-settled: user-directed — chosen over a single baseline file and over concatenation: feature files read by domain, and only a fresh-authored schema can be proven identical) Governs R1, R3.
- KTD2. **Live DB preserved by re-stamp, gated on equivalence checks, with a fresh checkpointed copy as rollback.** No restore code is written and no schema is rebuilt on the live file: app stopped, WAL checkpointed, a verified rollback copy taken (U2 step 1), one `UPDATE schema_migrations SET version=<final>` (dirty already `false`), then the app-boot guard (`db.go:134`) accepts it because version equals the final baseline version. Equivalence is proven before stamping by comparing a fresh baseline database against the live file semantically — pragma table/foreign-key/index inventories and normalized trigger SQL, seeded-category content, singleton row counts — plus integrity and foreign-key checks, using `sqlite3` shell queries. The whole-file copy route is rejected as a restore vehicle (it carries the version-4 stamp the app refuses under baseline code); the verified copy survives only as a rollback artifact paired with reverting the baseline commits. (session-settled: user-directed — chosen over dump→recreate→restore: data never moves, and the DB's own recorded constraints say recreating invites FK/seed hazards the learning corpus documents) Governs R2, R3.
- KTD3. **Three commits in phase order inside one PR.** Commit 1 (migrations) holds U1 (baseline files) and U3 (Go test updates) together, with U2 (live re-stamp) as a no-commit operator step after both land — never between them, or the old version-4 assertions break mid-PR. Commit 2 holds U4 (dead code, file + deps + baseline entries together or the Fallow gate flags stale/new findings mid-phase). Commit 3 holds U5 (each root-doc deletion with its plan absorption and reference retirement). Governs R4, R5, R7.

### High-Level Technical Design

```mermaid
flowchart TB
  A[Stop app, checkpoint WAL<br/>verified rollback copy] --> B[Fresh DB from<br/>feature-split baseline]
  B --> C{Equivalence vs live file<br/>schema · indexes · seeds · counts}
  C -->|match| D[Stamp live schema_migrations<br/>to final baseline version]
  C -->|mismatch| E[Halt phase<br/>investigate drift]
  D --> F[Boot app on live DB<br/>integrity + FK checks clean]
```

### Assumptions

- The dev server may be running against the WAL database at execution time (research observed a live `-shm`); U2 starts by stopping it, not by assuming it is stopped.
- `sqlite3` CLI (3.54.0) is available for U2's inventory and check queries; no Go backup code exists in-repo and none is added (modernc driver collision per `internal/db/migrate_driver.go:16-17`).
- Baseline ships up-only per feature area; the retired down-chain test is deleted outright in U3 rather than rewritten.

### Sequencing

U1 → U3 (tests must pass on the new baseline before the live file is touched) → U2 (operator step on the live DB, no commit) → U4 → U5. U4 and U5 are independent of the migration units and of each other. One creator per shared artifact: U1 alone creates every baseline file; U2 only stamps.

---

## Implementation Units

### U1. Author the feature-split baseline migration set

- **Goal:** Replace the eight historical migration files with sequential per-feature baseline files reproducing the final live schema exactly.
- **Requirements:** R1, R3.
- **Dependencies:** None.
- **Files:**
  - `internal/db/migrations/000001_baseline.up.sql` (modified in place into the first feature file, or removed and recreated under a feature name — either way exactly one up file per feature area remains, `000001`–`000005`, no down files)
  - New `internal/db/migrations/00000N_<feature>.up.sql` for the remaining areas, numbered exactly: 000001 core settings/accounts, 000002 transactions, 000003 email triage/sync, 000004 assistant, 000005 indexes and seeds last so covering indexes build on final tables
  - Deleted: `internal/db/migrations/000002_remove_transaction_merchant.up.sql`, `000002_remove_transaction_merchant.down.sql`, `000003_add_assistant_tables.up.sql`, `000003_add_assistant_tables.down.sql`, `000004_optimize_read_indexes.up.sql`, `000004_optimize_read_indexes.down.sql`
- **Approach:**
  1. Extract final DDL per object from the live schema (`sqlite_master`), taking text from the last-writing migration rather than paraphrasing (STRICT tables, timestamp CHECKs, per-column FK actions). Author to the live pragma definitions (column order/type/notnull/default/PK, foreign-key lists, index inventories), not to byte-identical `sqlite_master` text, which carries rename/ALTER formatting artifacts.
  2. Preserve live physical column order everywhere — notably `llm_assistant_model` last in `app_settings`, and `remark` (NOT NULL, trim CHECK) at `merchant`'s former position in `transactions`.
  3. Create exactly the 18 final indexes; the three indexes `000004` dropped (`idx_transactions_occurred`, `idx_transactions_account_occurred`, `idx_transactions_destination_account`) must not appear. Covering indexes use trailing key columns, never `INCLUDE`.
  4. Retain the 13-category seed inserts; no other seed data in migration files (singletons are seeded by `OpenDatabase`).
  5. No down files (KTD1). Do not recreate any dropped-column, dropped-index, or rebuild DDL from the historical chain.
- **Patterns to follow:** Final object definitions in `internal/db/migrations/000001_baseline.up.sql` (pre-`000002` objects), `000002_remove_transaction_merchant.up.sql` (`transactions_new`), `000003_add_assistant_tables.up.sql` (assistant tables, `llm_assistant_model`), `000004_optimize_read_indexes.up.sql` (final index DDL) — per KTD1.
- **Test scenarios:**
  - A fresh database migrated through the full set reports `schema_migrations` at the final version, `dirty=false`.
  - The fresh schema matches the live inventory semantically: pragma table/foreign-key/index inventories identical, trigger SQL identical after quoting/whitespace normalization, 13 seed categories identical by content.
  - Each of the five files applies cleanly in sequence on an empty database; no file references dropped objects (`merchant`, the three retired indexes).
- **Verification:** `go test ./internal/db/...` green on the new set (with U3 applied); fresh-vs-live semantic comparison identical.

### U2. Re-stamp the live database after equivalence proof

- **Goal:** Point `data/spender.db` at the final baseline version with its data untouched, gated on proven schema equivalence.
- **Requirements:** R2, R3. Covers AE1, AE2.
- **Dependencies:** U1, U3.
- **Files:** No tracked files. Operates on `data/spender.db` (untracked); creates one untracked rollback copy under `data/`.
- **Approach:**
  1. Stop the dev server/app process; checkpoint WAL (`PRAGMA wal_checkpoint(TRUNCATE)`) so no rows hide in sidecars. Take a fresh rollback copy (`sqlite3 .backup` to a dated untracked path under `data/`) and verify it before anything else: `schema_migrations` reads version 4, `dirty=false`, `integrity_check` clean, per-table counts recorded as the preservation baseline. Any failure here halts the phase — do not fall back to the older dump-shaped files in `data/` (stamped v7/v8, refused by the boot guard).
  2. Build a scratch database from the baseline set via the app boot path on a temp path (so `OpenDatabase` singleton seeds exist), and compare it semantically against the live file: `pragma_table_info` (name in order, type, notnull, default, pk), `pragma_foreign_key_list`, and `pragma_index_list`/`index_xinfo` per table must match exactly; trigger and table SQL compared after stripping identifier quoting and collapsing whitespace. Compare seeded `categories` by full row content live-versus-scratch; compare `app_settings` and `gmail_oauth` by row count only (the live singletons hold real user values a fresh boot cannot match).
  3. Run `PRAGMA integrity_check` and `PRAGMA foreign_key_check` on the live file.
  4. On any mismatch, halt (AE2) — do not stamp.
  5. On match, apply the single stamp update to the final baseline version (5), then boot the app against the live file and re-run integrity/FK checks plus all-table row counts against the recorded baseline. Rollback, if post-stamp boot fails or the PR is abandoned before merge: stop the app, remove `-wal`/`-shm` sidecars, restore the verified copy, and revert the baseline commits — under baseline code the v4-stamped copy alone is unbootable, and under main-branch code a DB stamped at 5 is refused, so stamp and code revert together.
- **Execution note:** This unit is an operator procedure, not code — prefer `sqlite3` shell queries; do not add a Go verification program.
- **Test expectation:** none -- operator procedure verified by the checks in Approach; the automated equivalent is U1/U3's fresh-schema test.
- **Verification:** App boots on the stamped live DB ("outside the current migration history" error absent); integrity/FK checks clean; row counts unchanged from pre-stamp recording; verified rollback copy retained until this verification passes, and its restore procedure (with commit revert) is recorded in step 5.

### U3. Update Go migration tests to the baseline set

- **Goal:** The Go suite asserts the new baseline reality and nothing about the retired chain.
- **Requirements:** R3, R4.
- **Dependencies:** U1.
- **Files:** `internal/db/db_test.go`
- **Approach:**
  1. `TestOpenDatabase_FreshSchemaDefaultsAndIndexes`: version assertion 4→5 (final baseline version); its index list and 13-category assertions already match the final schema and become the executable equivalence check — keep them.
  2. `TestOpenDatabase_MigratesV1RemoveMerchantPreservingForeignKeysAndDown` (lines 340–514): delete outright. The baseline ships no down files (KTD1), so no down/up round-trip test replaces it; its FK-preservation coverage is subsumed by the fresh-schema test's foreign-key check on a populated-by-seed database. Remove its v1-seed helper and every `merchant`-migration reference with it.
  3. `TestOpenDatabase_RejectsUnsupportedMigrationVersion` (version=8): unchanged — still valid against a final version below 8.
- **Patterns to follow:** Existing `t.TempDir()` file-backed fixture style in `internal/db/db_test.go`; never `:memory:`-only for FK-preservation scenarios.
- **Test scenarios:**
  - Fresh-schema test passes with the final-version assertion and full index/category inventory.
  - Unsupported-version rejection still triggers for version 8.
- **Verification:** `go test ./...` green; no test references `merchant` migration behavior or version 4.

### U4. Remove the six proven-dead items and their baseline entries

- **Goal:** Delete the five unused dependencies and `components/ui/collapsible.tsx`, with their Fallow baseline entries, in one commit.
- **Requirements:** R5, R6. Covers AE3.
- **Dependencies:** None (independent of U1–U3; sequenced after per KTD3).
- **Files:**
  - `package.json`, `bun.lock` (via `bun remove`)
  - `components/ui/collapsible.tsx` (deleted)
  - `fallow-baselines/dead-code.json` (six strings removed)
- **Approach:**
  1. Re-verify each item immediately before removal: `bunx fallow dead-code --trace` for the file per the AGENTS.md task map, plus import/CSS greps for each dependency. Any live hit keeps the item and escalates (AE3).
  2. `bun remove @shadcn/react cmdk embla-carousel-react input-otp react-resizable-panels` so manifest and lockfile move together.
  3. Hand-edit `fallow-baselines/dead-code.json`: delete the one `unused-file` string and the five `unused-dependency` strings (arrays become empty, which is valid); do not regenerate the file wholesale — its identity header is fallow-generated.
  4. Leave `.fallowrc.json` UI overrides and `fallow-baselines/health.json` untouched; `@base-ui/react` and `cn` are live and stay.
- **Test expectation:** none -- deletions of unreferenced items; proof is the green verification below, not new tests.
- **Verification:** `bun run typecheck`, `bun test`, and `bun run lint` pass; `bunx fallow audit --format json --quiet --explain --gate-marker agent` reports no new findings and no stale-baseline complaints for the removed entries.

### U5. Absorb root docs into their plans and delete them

- **Goal:** Zero markdown files directly under `docs/`, with every root doc's unique content surviving in its mapped plan and no dangling references left behind.
- **Requirements:** R7, R8, R9. Covers AE4, F2.
- **Dependencies:** None (independent; sequenced last per KTD3).
- **Files:**
  - Deleted: `docs/assistant-refactor-design.md`, `docs/daily-average-multi-line-design.md`, `docs/daily-average-spending-chart-design.md`, `docs/daily-average-spending-design.md`, `docs/fallow-codebase-improvement-design.md`, `docs/fallow-complexity-hotspots-design.md`, `docs/fallow-large-files-design.md`, `docs/local-llm-assistant-design.md`, `docs/local-llm-assistant-improvements-design.md`
  - Modified (absorption + reference retirement): the mapped plans in `docs/plans/` per the Sources mapping — principally `2026-12-08-1826-refactor-assistant-tanstack-ai-plan.md`, `2026-12-08-1433-feat-local-llm-financial-assistant-plan.md`, `2026-12-10-0053-feat-local-llm-assistant-improvements-plan.md`, `2026-12-08-1028-feat-daily-average-spending-plan.md`, `2026-12-08-1116-feat-daily-average-spending-chart-plan.md`, `2026-12-09-0947-feat-daily-average-multi-line-chart-plan.md`, `2026-12-08-0817-refactor-fallow-codebase-improvement-plan.md`, `2026-12-08-0855-refactor-split-large-files-plan.md`, `2026-12-08-1315-refactor-fallow-complexity-hotspots-plan.md`
- **Approach:**
  1. Per root doc, diff against its mapped plan (absorption target for `local-llm-assistant-design.md` is `2026-12-08-1433` only; the pipelined-sync plan is about the sync engine). Research found no substantive section missing — Locked decisions already live as Key Decisions/Requirements in the plans; dated Verified-facts snapshots need not survive verbatim.
  2. Confirm the one flagged sentence lands: `docs/fallow-large-files-design.md`'s deferral (400–500-line files and high-severity functions outside the 8 split files stay in `health.json`) goes into `2026-12-08-0855`'s Scope Boundaries/Deferred explicitly if not already there.
  3. In the same commit as each deletion, retire the mapped plan's `origin:` frontmatter and `Authority:`/Sources lines pointing at the deleted root doc, citing the plan itself or git history instead.
  4. Repo-wide grep for each deleted filename before deleting (excluding `node_modules/`, `.next/`, `.git/`, `.worktrees/` — worktree copies are out of scope per Scope Boundaries); any live reference outside the mapped plans blocks that deletion until resolved.
- **Test expectation:** none -- documentation-only changes; proof is the grep and the F2 gate per doc.
- **Verification:** `ls docs/*.md` returns nothing; grep for all nine former filenames returns no hits outside historical .lock/plan-history mentions explicitly accepted; `bun run lint` still passes (docs are not lint inputs, but the check confirms no collateral damage).

---

## Verification Contract

| Gate | Command / check | Proves |
|---|---|---|
| Go suite | `go test ./...` | R3, R4 — baseline set migrates fresh DBs, tests updated |
| TS suite | `bun test` | R6 — dead-code removal changed no behavior |
| Types | `bun run typecheck` | R5, R6 — no dangling imports from removed deps |
| Lint + Fallow | `bun run lint`; `bunx fallow audit --format json --quiet --explain --gate-marker agent` before commits | R5, R6 — no new findings, baseline entries clean |
| Live DB equivalence | `sqlite3` semantic schema comparison + `integrity_check` + `foreign_key_check` + row counts (U2) | R2, AE1, AE2 |
| Docs gate | `ls docs/*.md` empty; filename greps clean (U5) | R7, R8, AE4 |

`bun test` does not run Go tests — both suites are required gates, per research.

## Definition of Done

- Baseline set is the only migration history in `internal/db/migrations/`; a fresh DB reaches the exact final live schema (U1/U3 green).
- Live `data/spender.db` is stamped at the final baseline version (5), boots in the app, and passes integrity/FK/row-count checks against its pre-stamp recording; the verified rollback copy made in U2 is retained until then (the user's earlier dump may be deleted by the user afterward).
- `package.json`/`bun.lock` no longer list the five dependencies; `components/ui/collapsible.tsx` and its six baseline strings are gone; Fallow audit is clean with no new findings.
- No markdown file sits directly under `docs/`; each former root doc's unique content (at minimum the `fallow-large-files` deferral) is recorded in its mapped plan, and no `origin:`/`Authority:` line references a deleted file.
- No abandoned-attempt code, scratch databases, or dump artifacts are left in tracked paths; one PR with three phase commits (migrations, dead code, docs).
