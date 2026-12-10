# Concepts

> Shared domain vocabulary for this project — entities, named processes, and status concepts with project-specific meaning. Seeded with core domain vocabulary, then accretes as ce-compound captures and refreshes learnings; direct edits are fine. Glossary only, not a spec or catch-all.

## Accounts and Balances

### Provisional account

An account created automatically during Email admission when an extracted payment hint does not match any existing account.

Provisional accounts remain unconfirmed until the user confirms them or merges them into an existing confirmed account.

### Reconciliation

A timestamped balance anchor recording an account's actual balance at a specific point in time.

Live balances are computed from the latest anchor on or before the target timestamp plus transactions occurring after that anchor and on or before the target timestamp, excluding future-dated transactions.

### Spending cycle

The calendar month used for personal spending on the dashboard, from the first through the last day in the app's configured timezone. A credit card's billing cycle is separate: it runs between consecutive statement days — the account's configured statement day, clamped to the month's last day when the month is shorter — in the same timezone.

### Settled day

A calendar day in the app's configured timezone strictly before today (up until yesterday).

### Net spending

Expenses minus income within the selected Spending cycle and any active category or Tag filters. Transfers and credit card payments are excluded.

## Transactions

### Tag

A reusable label in the shared library that can be attached to multiple transactions.

Magic enrichment adds unmatched tag names to the transaction draft. Saving or confirming Combine resolves the names still selected to existing or newly created library tags.

### Magic enrichment

An action that uses source emails and each selected transaction's existing details to suggest updated fields and fills the form draft for review before saving.

### Combine

The operation that consolidates two or more transactions with the same currency and account assignment into one transaction with their summed amount. All selected transactions can also be unassigned.

### Transfer

A movement of funds between a source account and a destination account (including credit card payments) that updates both account balances without counting toward Net spending.

## Ingestion and Triage

### Email admission

The lifecycle that screens incoming emails before extraction (filtering billing statements and ignored templates), decides whether extracted emails become transactions, skipped drafts, or ignored items, and handles later promotion or statement-notice transitions.

### Sender triage policy

A sender-scoped template rule matched by normalized subject pattern and optional body cue that screens matching emails automatically during Email admission before LLM extraction.

### Manual import

A guided workflow for pasting or uploading structured transaction JSON directly into the ledger outside of Gmail sync.
