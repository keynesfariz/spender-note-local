# Concepts

> Shared domain vocabulary for this project — entities, named processes, and status concepts with project-specific meaning. Seeded with core domain vocabulary, then accretes as ce-compound captures and refreshes learnings; direct edits are fine. Glossary only, not a spec or catch-all.

## Tag

A reusable label in the shared library that can be attached to multiple transactions.

Magic enrichment adds unmatched tag names to the transaction draft. Saving or confirming Combine resolves the names still selected to existing or newly created library tags.

## Magic enrichment

An action that uses source emails and each selected transaction's existing details to suggest updated fields and fills the form draft for review before saving.

## Combine

The operation that consolidates two or more transactions with the same currency and account assignment into one transaction with their summed amount. All selected transactions can also be unassigned.

## Spending cycle

The calendar month used for personal spending on the dashboard, from the first through the last day in the app's configured timezone. Credit cards can have separate billing cycles.

## Net spending

Expenses minus income within the selected spending cycle and any active category or tag filters. Transfers and credit card payments are excluded.
