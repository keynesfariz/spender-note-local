---
title: Squash golang-migrate history into a fresh baseline and re-stamp the live DB after semantic equivalence proof
date: 2026-12-11
category: database-issues
module: SQLite Startup Migrations
problem_type: best_practice
component: database
severity: high
applies_when:
  - "A golang-migrate chain on STRICT SQLite tables has accumulated rebuild/ALTER steps and you want to replace it with a baseline set"
  - "Existing databases are stamped with versions from the old numbering and must keep their data"
  - "Verifying that a freshly authored baseline schema is identical to an upgraded live schema"
tags: [sqlite, migrations, golang-migrate, schema_migrations, baseline-squash, equivalence, go]
---

# Squash golang-migrate history into a fresh baseline and re-stamp the live DB after semantic equivalence proof

## Context

After four migrations (`000001`–`000004` in this repo), the chain contained populated-database transforms that should never run again: `000002` rebuilt `transactions` once (create-new/copy-with-backfill/drop/rename) to drop a column and backfill another, `000003` appended a column to `app_settings` via ALTER, and `000004` created covering indexes then dropped three superseded predecessors. Replacing that history with a baseline set looked trivial — concatenate the four `.up.sql` files — until three facts surfaced:

1. **Concatenation preserves dead DDL.** Columns and indexes created only to be dropped later would be created-then-dropped in the "baseline" too, and physical column order would depend on ALTER-append order rather than being a deliberate schema definition.
2. **The obvious equivalence check false-halts.** The live file's stored SQL carries rebuild artifacts — a quoted `"transactions"` table name from the `000002` rename, an `, llm_assistant_model` line appended by `000003`'s ALTER — that no cleanly authored `CREATE TABLE` reproduces byte-for-byte.
3. **Version numbers are reused, and that is dangerous.** Serializing the live database's stamp from the old numbering onto the new one is the whole migration for existing data — but any *other* database still stamped 1–4 now collides with baseline versions 1–5 and, on first boot, attempts baseline steps whose objects already exist, wedging `schema_migrations` dirty.

The chosen operation — now shipped on `main` as five up-only baseline files (`000001_core` … `000005_indexes_seeds`): author the baseline fresh from the final live schema, prove semantic equivalence against the live file, re-stamp the live database in place, and guard the boot path against legacy stamps. The procedure below is the record of how that operation was performed; the guard and fresh-schema test remain the durable parts.

## Guidance

### Author the baseline fresh; never concatenate history

Take each object's DDL from the **last migration that wrote it**, or from the live schema (`sqlite_master`) when a rename/ALTER obscures provenance — whichever gives the final form — then re-emit it cleanly:

- `transactions`: the rebuild target's definition (no dropped column, successor column `NOT NULL` with its CHECK), at the column position the rebuild left it.
- `app_settings`: original columns **plus** the ALTER-appended column, written last in the column list to preserve live physical order.
- Indexes: only the final set. Indexes an old migration created *and* dropped must not appear at all — equivalence is over the final state, not the historical union.
- Seeds: migration-seeded rows (here the 13 system categories) stay in the baseline; singleton rows seeded by application boot code (`OpenDatabase` inserts in `internal/db/db.go`) must not.
- Ship **up-only**. No production code in this repo runs down migrations; per-feature down files would double the authored surface to serve tests only. Rollback is file-copy + code revert (below), not `Steps(-n)`.

Split by feature area as sequential versions when the set is large enough that one file stops being scannable (this repo: core, transactions, senders/email/sync, assistant, indexes/seeds last). Numbering is the only coupling: golang-migrate applies the embedded files in version order through the unchanged driver (`internal/db/db.go` `runMigrations`, `internal/db/migrate_driver.go` — FK OFF outside the transaction, `foreign_key_check` before COMMIT; see [sqlite-table-rebuild-begin-immediate-goroutes.md](sqlite-table-rebuild-begin-immediate-goroutes.md)).

### Prove equivalence semantically, never textually

Compare a fresh database built from the baseline against the live file over **pragma inventories**, not stored SQL text:

- `PRAGMA table_info` per table: column names **in order**, types, notnull, defaults, PK.
- `PRAGMA foreign_key_list` per table: exact match.
- `PRAGMA index_list` + `index_xinfo`: exact match, including index origin and covering-column order.
- Trigger/view SQL compared after stripping identifier quoting and collapsing whitespace.
- Seeded tables compared by **full row content**, scoped to what the *migration* seeds. Application-boot singletons hold real user values on the live file (here: a connected `gmail_oauth` row, customized `app_settings`) that a fresh boot cannot reproduce — compare those by row count only, and build the scratch database through the app boot path so its singleton seeding actually happened.
- `PRAGMA integrity_check` = `ok`, `foreign_key_check` empty, and per-table row counts recorded pre-stamp as the preservation baseline.

Physical column order is load-bearing even though GORM reads by name: `sqlite3` `.dump` emits positional INSERTs, so a baseline that reorders columns silently breaks dump-based tooling against the live schema.

### Re-stamp in place; do not dump/recreate/restore

For a database already at the final schema, the data never needs to move:

1. Stop the app (all processes that open the DB) and checkpoint WAL (`PRAGMA wal_checkpoint(TRUNCATE)`).
2. Take a fresh rollback copy (`sqlite3 .backup` to a dated untracked path) and verify it before touching anything: stamp reads the old final version with `dirty=false`, integrity clean, counts recorded. Do not trust pre-existing dump-shaped files unexamined — in this repo the older copies in `data/` were stamped v7/v8 from an earlier numbering era and are refused by both old and new code.
3. Run the semantic equivalence proof above. Any mismatch halts the operation; never stamp a drifted schema, because no migration will ever run again to fix it.
4. Apply the single stamp update (`UPDATE schema_migrations SET version=<final>, dirty=0`), boot the app, and re-run integrity/FK checks plus all-table counts against the pre-stamp recording.

Dump→recreate→restore was rejected for this repo: restoring data-only SQL reintroduces seed collisions (baseline-seeded categories and boot-seeded singletons vs dump rows — `INSERT OR IGNORE` silently keeps seed values, `REPLACE` can cascade), positional INSERTs demand exact column-order matching, and loading under FK discipline re-creates the cascade hazards the table-rebuild learning documents. It also leaves the stamp problem unsolved — a verbatim dump carries the old version row, which the boot guard refuses under baseline code.

### Guard the reused-version collision at boot

After a squash, stamps 1..N−1 are ambiguous: a genuine interrupted fresh install can sit at an intermediate version, and so can a legacy database. Discriminate with **legacy-only schema markers**, never the stamp alone:

| Stamp | Legacy marker (baseline never creates it) |
|---|---|
| 1 | Dropped column still present (`transactions.merchant`) |
| 2–3 | Index dropped by the old final migration (`idx_transactions_occurred`) |
| 4 | A last-file-only index already present (`idx_categories_name`, from old `000004`) |

On a marker hit, refuse **before** `m.Up()` with an error naming the equivalence-checked re-stamp (or restore-plus-code-revert) — leaving `schema_migrations` untouched. Without the guard, golang-migrate stamps the target version dirty *before* running the body (`SetVersion(target, true)`), so one mistaken boot wedges the very backup copy operators reach for during rollback. This is implemented as `legacyStamped` in `internal/db/db.go`, with a regression test in `internal/db/db_test.go` staging a final-schema database stamped 4 and asserting clean refusal with the stamp unchanged.

Likewise, the outside-history refusal (a baseline-stamped DB booted under pre-squash code) must direct operators to the paired restore — restore the pre-squash copy **together with** reverting the baseline commits — never to "a new database file," which abandons live data for an empty schema. Stamp and code always move together: a pre-squash stamp is refused by baseline code, and a baseline stamp (v5+) is refused by pre-squash code.

### Make the fresh-schema test the durable equivalence check

The one-time operator proof drifts out of relevance; the test suite does not. The fresh-schema test should assert the **complete** final index inventory by name plus a total count (here: 18 `idx_%` indexes in `TestOpenDatabase_FreshSchemaDefaultsAndIndexes`, `internal/db/db_test.go`), so dropping or renaming any baseline index — including behavioral guards like the partial unique `idx_sync_runs_single_running` — fails CI. A 12-of-18 presence-only list passed while six indexes were unasserted; presence subsets are silent passes, set equality is a contract.

## Why This Matters

- **A re-stamp without proof is silent schema drift.** Once the stamp claims the final version, no migration ever runs again (`ErrNoChange`). Every equivalence shortcut taken before stamping becomes permanent, undetectable divergence between code assumptions and the live schema.
- **Textual diffing inverts the gate's purpose.** It halts on typography (quoted names, ALTER-appended lines) while passing real differences hidden inside identical-looking text. Semantic inventories check what the engine actually enforces: columns, FKs, indexes, triggers.
- **The rollback copy corrupts itself on first mistaken use.** Restoring a v4 backup and booting baseline code *before* reverting code is the natural operator sequence; without the guard it dirty-wedges the backup. The guard turns that sequence into a clean refusal with the recovery instructions in the error.
- **Dump/restore reintroduces solved hazards.** Seed collisions, FK load ordering, and positional-column coupling are exactly the failure families the existing rebuild learning catalogs; moving no data avoids all of them by construction.

## When to Apply

- Replacing a golang-migrate (or equivalent) history whose early steps are populated-DB transforms — rebuilds, ALTER appends, create-then-drop indexes — with a baseline set.
- Any squash where existing databases sit at the old final version and hold data that must survive.
- Editing baseline files later: re-run the semantic comparison against a known-good final schema before shipping, and keep the fresh-schema test's index set equality green.

Do not apply the re-stamp to a database whose schema was *not* proven equal (intermediate old versions v1–v3 have genuinely different schemas — they need the marker-discriminated refusal plus a data migration or rebuild, not a stamp), and do not use it when the baseline intentionally changes the schema: then it is a real migration, versioned normally.

## Examples

Baseline header intent (final-state DDL, authored from the last writer of each object):

```sql
-- internal/db/migrations/000002_transactions.up.sql (excerpt)
CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK (source_type IN ('gmail', 'manual')),
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  ...
  remark TEXT NOT NULL CHECK (length(trim(remark)) > 0),
  ...
) STRICT;
```

Boot guard shape (`internal/db/db.go`):

```go
if legacy, err := legacyStamped(sqlDB, version); err != nil {
    return err
} else if legacy {
    return fmt.Errorf("database schema version %d predates the squashed baseline; prove schema equivalence and re-stamp to version %d, or restore a backup paired with reverting the baseline commits", version, squashedBaselineFinalVersion)
}
```

Operator stamp (app stopped, rollback copy verified first):

```sql
UPDATE schema_migrations SET version=5, dirty=0;
```
