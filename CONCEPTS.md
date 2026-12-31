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

### Category

The single classification each transaction belongs to at a time, chosen from the shared category library. Unlike a Tag, a transaction never has several categories at once.

Deleting a category does not delete its transactions: they are reassigned to a replacement category, as are email extractions filed under the deleted category's name. The system default category, Other, is read-only and is the fallback replacement when none is chosen; it cannot be deleted or promoted into a user-editable category.

### Magic enrichment

An action that uses source emails and each selected transaction's existing details to suggest updated fields and fills the form draft for review before saving.

### Combine

The operation that consolidates two or more same-currency expense transactions, possibly across different accounts (including unassigned rows), into one transaction with their summed amount.

### Transfer

A movement of funds between a source account and a destination account (including credit card payments) that updates both account balances without counting toward Net spending.

Each leg of a Transfer has its own posting time — the datetime that leg is posted to its account — which defaults to the transaction time when left blank.

### Unassigned account

The state of a transaction that belongs to no account, held under a sentinel value in form state until the user assigns a real account or the transaction is saved without one. An Unassigned transaction affects no account balance.

### Reviewed

A transaction the user has explicitly marked as reviewed, as distinct from merely created or imported. Unreviewed transactions are the ones surfaced by the Needs review filter; the term here is about transactions, not accounts awaiting confirmation.

### Remark

The free-text label describing what an expense was for. It is required on expense transactions and optional on income.

### Note

Free-form text attached to a transaction, optionally populated by Magic Enrich and editable from the transaction inspector. Transaction search matches note text in addition to the remark.

## Ingestion and Triage

### Email admission

The lifecycle that screens incoming emails before extraction (filtering billing statements and ignored templates), decides whether extracted emails become transactions, skipped drafts, or ignored items, and handles later promotion or statement-notice transitions.

### Billing statement

An email notice stating the balance due on a credit card for a billing cycle, as distinct from a charge notice for an individual purchase. Billing statements are screened out during Email admission before extraction; their total and due date never become a transaction.

### Sender triage policy

A sender-scoped template rule matched by normalized subject pattern and optional body cue that screens matching emails automatically during Email admission before LLM extraction.

### Manual import

A guided workflow for pasting or uploading structured transaction JSON directly into the ledger outside of Gmail sync.
