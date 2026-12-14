---
title: Release SQLite savepoints and propagate cancellation when swallowing sub-operation errors
date: 2026-11-30
category: database-issues
module: Email Admission
problem_type: best_practice
component: database
severity: high
applies_when:
  - "A best-effort multi-statement write runs inside db.RunImmediateTx and its error is swallowed"
  - "The sub-operation can be called repeatedly in a loop inside one SQLite transaction"
tags: [sqlite, gorm, go, savepoint, rollback, request-cancellation, email-admission]
---

# Release SQLite savepoints and propagate cancellation when swallowing sub-operation errors

## Context

During the Email admission refactor, provisional account creation (`CreateProvisionalAccountForExtractionInTx`) was unified to swallow errors and save transactions unassigned across sync and triage. Because `CreateProvisionalAccountForExtractionInTx` inserts into `accounts` before `replaceAccountIdentifiers` inside the caller's `db.RunImmediateTx`, swallowing an error from the second statement without a savepoint leaves an orphaned provisional `accounts` row in the outer transaction. See [Email admission](../../../internal/domain/email_admission.go) and [Provisional account matching](../../../internal/domain/accounts_matching.go).

## Guidance

- Wrap any best-effort multi-statement write inside `db.RunImmediateTx` with `SAVEPOINT <name>` before the call and `RELEASE SAVEPOINT <name>` on success.
- On error, execute `ROLLBACK TO SAVEPOINT <name>` **followed by** `RELEASE SAVEPOINT <name>`. In SQLite, `ROLLBACK TO SAVEPOINT` reverts changes but leaves the savepoint on the transaction stack; omitting `RELEASE SAVEPOINT` leaks savepoints when the helper runs in a loop (such as `ApplyTriageVerdict` promoting sibling emails).
- Never swallow a canceled context: when `tx.Statement.Context.Err() != nil`, stop best-effort cleanup and propagate that context error so `db.RunImmediateTx` rolls back the outer transaction cleanly on the single pooled SQLite connection (`SetMaxOpenConns(1)`). Cleanup errors on that cancellation path may be discarded in favor of the context error (as `createProvisionalAccountBestEffortInTx` does); on non-cancellation paths, propagate `ROLLBACK TO SAVEPOINT` / `RELEASE SAVEPOINT` errors.
- Keep the regression test at the domain interface using a SQLite `BEFORE INSERT` trigger on the secondary table (`account_identifiers`) to prove zero orphan rows remain after a mid-operation failure. See [Email admission tests](../../../internal/domain/email_admission_test.go).

## Why This Matters

This repository uses raw `BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK` on a pinned GORM connection with `SetMaxOpenConns(1)`. Swallowing a partial-write error without a savepoint corrupts ledger state with orphan accounts; omitting `RELEASE SAVEPOINT` accumulates savepoints across sibling loops; and swallowing a canceled context or failed savepoint cleanup can leave the sole pooled connection in an inconsistent state. [Transaction helper](../../../internal/db/tx.go) · [Database setup](../../../internal/db/db.go)

## When to Apply

Use this pattern whenever a sub-operation inside `db.RunImmediateTx` performs more than one SQL write and callers intentionally tolerate its failure. Do not add savepoints around operations whose errors already roll back the entire outer transaction.
