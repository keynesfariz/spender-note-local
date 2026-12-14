---
title: SQLite table-rebuild migrations must serialize startup and disable foreign keys outside BEGIN IMMEDIATE
date: 2026-11-23
last_updated: 2026-11-28
category: database-issues
module: SQLite Startup Migrations
problem_type: database_issue
component: database
symptoms:
  - "Multiple Next.js goRoutes API processes call OpenDatabase concurrently on startup and race on schema migrations"
  - "Dropping a rebuilt parent table such as transactions while PRAGMA foreign_keys = ON cascade-deletes child rows in transaction_sources and transaction_tags and nulls transfer_requests.transaction_id"
  - "Placing PRAGMA foreign_keys = OFF inside an active BEGIN IMMEDIATE transaction is silently ignored by SQLite"
  - "Renaming the original parent table via ALTER TABLE ... RENAME TO *_old rewrites child foreign-key targets in sqlite_master to the temporary table name"
root_cause: data_integrity
resolution_type: migration
severity: high
tags: [sqlite, strict-tables, migrations, foreign-keys, golang-migrate, nextjs-goroutes, concurrency, go]
---

# SQLite table-rebuild migrations must serialize startup and disable foreign keys outside BEGIN IMMEDIATE

## Problem

In this repo (module `cashnote`), SQLite tables use `STRICT` with inline `CHECK` constraints (`internal/db/migrations/`), which SQLite cannot modify in place with `ALTER TABLE` and therefore require a table-rebuild migration (`CREATE TABLE *_new`, `INSERT ... SELECT`, `DROP TABLE`, `ALTER TABLE RENAME`). The baseline set is currently up-only (see [sqlite-migration-squash-baseline-restamp.md](sqlite-migration-squash-baseline-restamp.md)); the rebuild sequence below is the standing procedure for the next STRICT rebuild, restated against the current numbering, not a description of a migration still in the set.

Two hazards combine during startup migrations:

1. **Multi-process startup contention:** Under Next.js `experimental: { goRoutes: true }`, loading a page fires concurrent API route requests, each running in its own Go process and calling `db.OpenDatabase` (`internal/db/db.go`).
2. **Incoming foreign keys on parent tables:** Tables like `transactions` are referenced by child tables (`transaction_sources` and `transaction_tags` with `ON DELETE CASCADE`, and `transfer_requests` with `ON DELETE SET NULL`, now defined in `internal/db/migrations/000002_transactions.up.sql`). Rebuilding a referenced parent table without properly scoping `PRAGMA foreign_keys` either destroys child data or breaks child table definitions.

## Symptoms

- Concurrent `OpenDatabase` calls across Next.js Go route processes collide if migrations are not serialized before schema inspection and execution.
- Executing `DROP TABLE transactions` during a rebuild while `PRAGMA foreign_keys = ON` cascade-deletes rows from `transaction_sources` and `transaction_tags` and sets `transfer_requests.transaction_id` to `NULL`.
- Putting `PRAGMA foreign_keys = OFF` inside a migration script executed inside `BEGIN IMMEDIATE` or `sql.Tx` succeeds without error while SQLite silently ignores the pragma change.
- Renaming the original parent table first (`ALTER TABLE transactions RENAME TO transactions_old`) in SQLite causes SQLite to rewrite child `REFERENCES transactions(id)` clauses to `transactions_old(id)`, leaving dangling foreign-key targets once `transactions_old` is dropped.

## What Didn't Work

- **GORM `DEFERRED` transactions (`gdb.Transaction(...)`) for table rebuilds:** `DEFERRED` transactions do not acquire SQLite's write lock until the first write, allowing concurrent route processes to inspect `sqlite_master` simultaneously and race on `*_new`.
- **Putting `PRAGMA foreign_keys = OFF` or transaction control inside `.sql` migration files:** SQLite ignores `PRAGMA foreign_keys` inside any active transaction, and explicit `BEGIN`/`COMMIT` statements conflict with the driver's outer `BEGIN IMMEDIATE` transaction.
- **Toggling `PRAGMA foreign_keys` on a pooled `*sql.DB` or before `ROLLBACK`:** Without pinning a dedicated `*sql.Conn`, pragmas can hit different connections; restoring `PRAGMA foreign_keys = ON` while the transaction is still active (before `ROLLBACK`) is likewise ignored, leaving the sole pooled writer connection (`SetMaxOpenConns(1)`) with foreign keys off.
- **Renaming the old table (`ALTER TABLE transactions RENAME TO transactions_old`):** Rewrites child foreign-key references in `sqlite_master` to point at `transactions_old`.
- **Running rebuild migration scripts directly via `sqlite3` CLI:** Bypasses both `withMigrationLock` (`flock`) and `sqliteMigrateDriver.Run`'s outer `PRAGMA foreign_keys = OFF` lifecycle, risking `CASCADE` / `SET NULL` data loss if `foreign_keys = ON` is active.

## Solution

This repo serializes startup migrations across processes with a file lock and executes each `golang-migrate` SQL script inside a single-connection driver (`sqliteMigrateDriver.Run`) that scopes `PRAGMA foreign_keys = OFF` strictly outside `BEGIN IMMEDIATE`:

1. **Cross-process startup lock & single writer pool (`internal/db/db.go`):**
   - `OpenDatabase` wraps file preparation, `PRAGMA` setup (`journal_mode=WAL`, `synchronous=NORMAL`, `foreign_keys=ON`, `busy_timeout=5000`), `sqlDB.SetMaxOpenConns(1)`, and `runMigrations` inside `withMigrationLock` (`syscall.Flock` `LOCK_EX` on `<dbPath>.migrate.lock` for file-backed databases).
   - `runMigrations` loads embedded `internal/db/migrations/*.sql` via `iofs`, initializes `newSQLiteMigrateDriver(sqlDB)`, rejects unversioned legacy databases (`version < 1` when `app_settings` exists), and runs `m.Up()`.

2. **Pinned connection & outside-tx `PRAGMA foreign_keys` lifecycle (`internal/db/migrate_driver.go`):**
   - `sqliteMigrateDriver.Run` acquires a single dedicated `*sql.Conn` (`d.db.Conn(ctx)`).
   - It executes `PRAGMA foreign_keys = OFF` **before** `BEGIN IMMEDIATE`, and registers `defer` cleanups in LIFO order: `defer conn.Close()`, then conditional `PRAGMA foreign_keys = ON` (`if !fkRestored`), then conditional `ROLLBACK` (`if !committed`). On any error before commit, `ROLLBACK` runs *first* (exiting the active transaction), then `PRAGMA foreign_keys = ON` restores enforcement on the connection, then `conn.Close()` returns it to the pool.
   - Inside `BEGIN IMMEDIATE`, it executes the migration body, runs `PRAGMA foreign_key_check` (scanning and closing rows and returning an error if `fkViolations > 0`), runs `COMMIT`, and restores `PRAGMA foreign_keys = ON`.

```go
// Abridged from internal/db/migrate_driver.go (sqliteMigrateDriver.Run)
conn, err := d.db.Conn(ctx)
defer conn.Close()

// Disable foreign keys outside the transaction because SQLite ignores PRAGMA foreign_keys inside an active tx.
_, err = conn.ExecContext(ctx, "PRAGMA foreign_keys = OFF")
fkRestored := false
defer func() {
	if !fkRestored {
		_, _ = conn.ExecContext(context.Background(), "PRAGMA foreign_keys = ON")
	}
}()

_, err = conn.ExecContext(ctx, "BEGIN IMMEDIATE")
committed := false
defer func() {
	if !committed {
		_, _ = conn.ExecContext(context.Background(), "ROLLBACK")
	}
}()

_, err = conn.ExecContext(ctx, string(body))
rows, err := conn.QueryContext(ctx, "PRAGMA foreign_key_check")
// Count rows, close rows, fail if fkViolations > 0 (triggers ROLLBACK -> PRAGMA foreign_keys = ON)

_, err = conn.ExecContext(ctx, "COMMIT")
committed = true
_, err = conn.ExecContext(ctx, "PRAGMA foreign_keys = ON")
fkRestored = true
```

3. **`CREATE *_new` -> copy -> `DROP` -> `ALTER RENAME` SQL sequence** (historical example: the former `000002_remove_transaction_merchant.up.sql`, since folded into the up-only baseline in `000002_transactions.up.sql` by the squash — see [sqlite-migration-squash-baseline-restamp.md](sqlite-migration-squash-baseline-restamp.md)):
   - `DROP TABLE IF EXISTS transactions_new;`
   - `CREATE TABLE transactions_new (...) STRICT;` with updated columns and `CHECK` constraints
   - `INSERT INTO transactions_new (...) SELECT ... FROM transactions;`
   - `DROP TABLE transactions;`
   - `ALTER TABLE transactions_new RENAME TO transactions;`
   - Recreate all current indexes on the rebuilt table (and verify any triggers or views referencing it).

## Why This Works

- **Cross-process serialization:** `withMigrationLock` (`flock`) plus `BEGIN IMMEDIATE` and `PRAGMA busy_timeout = 5000` ensure only one Go route process runs pending `golang-migrate` versions while sibling processes wait cleanly and observe the updated `schema_migrations` version as a no-op (`migrate.ErrNoChange`).
- **Connection-pinned FK suppression & clean rollback:** Because `PRAGMA foreign_keys` is connection-scoped and SQLite ignores changes to it inside a transaction in *both* directions (`OFF` and `ON`), pinning `*sql.Conn` and ordering LIFO defers (`ROLLBACK` before `PRAGMA foreign_keys = ON`) ensures foreign keys are off for `DROP TABLE` and reliably restored on `COMMIT` or `ROLLBACK`.
- **Child FK preservation:** Because `DROP TABLE transactions` runs with foreign keys off, SQLite does not fire child `ON DELETE CASCADE` or `ON DELETE SET NULL` actions, and because the table is recreated as `transactions_new` and renamed to `transactions` (never `transactions RENAME TO transactions_old`), child schemas (`transaction_sources`, `transaction_tags`, `transfer_requests`) keep referencing `transactions(id)`.
- **Atomic referential verification & caveats:** Running `PRAGMA foreign_key_check` before `COMMIT` catches orphaned child or parent references and rolls back the DDL and data copy atomically. Note two migration caveats: `golang-migrate` records `dirty = true` in `schema_migrations` outside `Run`'s transaction before running the SQL, so a failed migration rolls back schema/data cleanly while leaving `schema_migrations` marked dirty until resolved; and this repo now ships up-only baselines with no `.down.sql` files, so rollback is file-copy plus code revert, not a down migration (see [sqlite-migration-squash-baseline-restamp.md](sqlite-migration-squash-baseline-restamp.md)).

## Prevention

- Always run schema upgrades through embedded `golang-migrate` migrations (`runMigrations` / `sqliteMigrateDriver.Run`). Never pipe table-rebuild migration scripts directly into `sqlite3` (which bypasses `<dbPath>.migrate.lock` and risks `PRAGMA foreign_keys = ON` cascades).
- Keep migration scripts free of `BEGIN`/`COMMIT`/`ROLLBACK` and `PRAGMA foreign_keys` statements; `sqliteMigrateDriver.Run` manages both around the script.
- For every `STRICT`/`CHECK` parent-table rebuild, use `DROP TABLE IF EXISTS <table>_new` -> `CREATE TABLE <table>_new` -> `INSERT ... SELECT` -> `DROP TABLE <table>` -> `ALTER TABLE <table>_new RENAME TO <table>` -> recreate every index (and inspect `sqlite_master` for triggers or views referencing `<table>`, since `PRAGMA foreign_key_check` only validates FK rows). Never rename an existing parent table to `*_old`. Recreate the indexes defined for the rebuilt table in the current baseline (for `transactions`, the 7 transaction indexes in `000005_indexes_seeds.up.sql`).
- Add file-backed (`t.TempDir()`, not only `:memory:`) upgrade, idempotent-reopen, and failure-rollback tests in `internal/db/db_test.go` with populated child FK rows, asserting preserved child counts, empty `pragma_foreign_key_check`, recreated indexes, and `PRAGMA foreign_keys = 1` afterward (see `TestSQLiteMigrateDriver_RollsBackAndRestoresForeignKeysOnFailure` and `TestOpenDatabase_ConcurrentStartupMigrationsSerializeCleanly`; there are no down-migration tests — the baseline is up-only).

## Related

- [Database setup and flock migration lock](../../../internal/db/db.go)
- [SQLite golang-migrate driver](../../../internal/db/migrate_driver.go)
- [Transactions table in the current baseline](../../../internal/db/migrations/000002_transactions.up.sql)
- [Migration squash and re-stamp procedure](sqlite-migration-squash-baseline-restamp.md)
- [Migration FK preservation and rollback tests](../../../internal/db/db_test.go)
