---
title: Billing statement emails extracted with future due dates inflate reconciled credit card balances
date: 2026-11-22
category: logic-errors
module: Account Reconciliation & Gmail Sync
problem_type: logic_error
component: service_layer
related_components:
  - background_job
symptoms:
  - "Reconciling a credit card to its actual balance immediately snaps back to a higher balance on the next load (e.g., IDR 9,882,004 jumping to IDR 19,021,553)"
  - "Monthly credit card billing statement emails are imported as card_charge transactions with Unknown Merchant and an occurred_at_utc set to the future payment due date"
  - "Repeated reconciliations at the current timestamp record identical negative adjustments without fixing the displayed balance owed"
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [reconciliation, credit-card, billing-statement, future-date, llm-extraction, sqlite, go]
---

# Billing statement emails extracted with future due dates inflate reconciled credit card balances

## Problem
When a monthly credit card billing statement email is misclassified as a `card_charge` with its future payment due date as `occurred_at_utc`, reconciling the credit card account to its true balance immediately snaps back to the inflated balance on the next load.

## Symptoms
- Reconciling a credit card (e.g., `Smbci ••6039`) to `IDR 9,882,004` immediately displays `IDR 19,021,553` (`+IDR 9,139,549`), and reconciling again records `-IDR 9,139,549` repeatedly without changing the computed balance.
- A single `gmail` transaction row (`Unknown Merchant`, `Other`) has `occurred_at_utc` weeks in the future (the statement's `Due Date`, e.g., `2026-12-08`) while its `raw_emails` source is a monthly billing statement (`Billing Statement of Jenius Credit Card Platinum d-Card`).

## What Didn't Work
- **Relying solely on a single `non_transaction` prompt bullet:** Small local GGUF models still classified a billing statement email containing `Total Billing (IDR): 9,139,549.26` and `Due Date: 08 Dec 2026` as `card_charge` when prompted only with `"bank statements... are non_transaction"` (the prompt now lives in `internal/llm/prompt.go`).
- **Re-reconciling the account at "now":** Because the balance sum had no upper time bound, any transaction dated after `now` stayed permanently above every new reconciliation anchor.

## Solution

1. **Bound live balance queries by posted-at and surface future-dated rows (`internal/domain/accounts_balance.go`):**
   - `computeAccountBalanceAsOf(gdb, account, asOfUtc, nowUtc)`, now delegating to `projectAccountSummaries` over `movementAggregateQuery`, bounds balance aggregates with `posted <= asOf` (posted = `COALESCE(source_posted_at_utc, occurred_at_utc)`) and counts rows posted after now separately. The balance invariant itself is stated in `CONCEPTS.md` (Reconciliation) and restated for query rewrites in [sqlite-covering-indexes-and-query-plan-guards.md](../database-issues/sqlite-covering-indexes-and-query-plan-guards.md); keep this learning for the incident and the filter below.
   - `future_transaction_count` on `AccountSummary` (`internal/domain/accounts.go`) and the exclusion badge in `components/accounts/account-card.tsx` keep mis-dated rows visible for manual cleanup.
   - `reconcileAccountAt` evaluates as-of `recorded_at_utc` and rejects future `recorded_at_utc > nowUtc`.

2. **Filter billing statement emails deterministically before LLM extraction (`internal/domain/email_admission.go`, `internal/llm/prompt.go`):**
   - `IsBillingStatementEmail(subject, cleanedText, countryCode)` catches unmistakable statement subjects and paired statement-body cues; the universal lists live in `internal/domain/email_admission.go` and the Indonesian phrases in `countries/ID.json` (`billingStatementFilter`), layered in by country code.
   - `ScreenPendingEmail` records matching emails as `non_transaction` (`extraction_model = 'rule:billing_statement'`) before invoking the LLM, and the extraction prompt (`internal/llm/prompt.go`) explicitly reinforces never classifying a billing statement or its due date as `card_charge`.

## Why This Works
- **Upper-bounded anchor queries prevent time-travel corruption:** An anchor-based ledger (`anchor + SUM(tx after anchor)`) only reflects the balance "as of T" when the sum is bounded by posted-at `<= T`. Without that upper bound, any row posted after `T` escapes every reconciliation until wall-clock time catches up.
- **Deterministic pre-filtering removes prompt-compliance risk for known non-transactions:** Monthly billing statements have high-signal structural phrases and paired fields (`Total Billing` + `Minimum Payment` / `Due Date`). Filtering them in Go before invoking the local GGUF model prevents mis-extraction and saves inference time, while keeping legitimate receipts and card charge alerts untouched.

## Prevention
- **Regression tests:**
  - `internal/domain/accounts_test.go` (`TestFutureDatedTransactions_ExcludedFromBalanceAndCounted`, `TestCreditCardStatementReconciliation_PreservesUnbilledSpending`, `TestBackdatedReconciliation_PreservesNewerAnchor`) verifies that future-dated transactions are excluded from both confirmed and provisional account balances, counted in `future_transaction_count`, and that future reconciliation timestamps are rejected.
  - `internal/domain/email_admission_test.go` (`TestIsBillingStatementEmail_DetectsStatementsWithoutFalsePositives`) verifies billing statements are skipped without calling the LLM while legitimate card charges and receipts pass through.
- **Ledger query invariant:** Any balance or net-flow query anchored to a timestamp `T` must apply both a lower bound (when anchored) and an upper bound (posted-at `<= T`) across every branch, including unanchored/provisional accounts.

## Related Issues
- `docs/solutions/logic-errors/gmail-sync-sender-cursor-and-timestamp-null.md` — sibling Gmail sync runner learning in `internal/syncrunner/runner.go`.
