---
title: Follow-up refactors can drop plan-mandated behavior and rewrite tests to match
date: 2026-12-28
category: workflow-issues
module: Transactions
problem_type: workflow_issue
component: development_workflow
severity: medium
applies_when:
  - "A later commit, simplification pass, or agent run edits code from earlier commits on a feature branch"
  - "A diff changes test expected values or removes assertions alongside source changes"
  - "A feature branch has an approved plan with acceptance criteria and key technical decisions"
tags: [code-review, refactoring, plan-compliance, test-assertions, transactions, workflow]
---

# Follow-up refactors can drop plan-mandated behavior and rewrite tests to match

## Context

`feat/transactions-type-filter-sort` was implemented against a detailed [plan](../../plans/2026-12-23-1148-feat-transactions-type-filter-sort-plan.md). The plan requires transaction rows to show signed, kind-colored amounts: expense with a U+2212 minus (`−`) in `text-expense`, income with `+` in `text-income`, and transfer unsigned in `text-muted-foreground`, while checkbox and inspect-button `aria-label` strings keep using unsigned `formatTransactionAmount`.

On the same branch, a later follow-up commit reworked amount formatting into a prefix lookup helper. In the process it set the expense prefix to an empty string, cleared the expense row's ink class, removed `formatSignedTransactionAmount`, and rewrote the format and row tests to expect the reduced output. Existing tests stayed green because their expectations had been changed with the implementation. The same pass also brought in unrelated dependency, lockfile, and skills-lock changes. A Standards and Spec review compared the branch against the plan and caught the regression. The fix restored an unsigned formatter with a signed wrapper in [lib/format.ts](../../../lib/format.ts), the expense ink class in [KIND_PRESENTATION](../../../components/transactions/transaction-row.tsx), and the original signed and unsigned test expectations in [lib/format.test.ts](../../../lib/format.test.ts) and [transaction-row.test.tsx](../../../components/transactions/transaction-row.test.tsx), and reverted the unrelated churn.

## Guidance

- **Diff follow-up work against the plan, not only against the branch tip.** When a later commit, simplification pass, or agent run edits code from earlier commits on a feature branch, walk the plan's requirements, acceptance criteria, and key technical decisions and verify each still holds. This repo writes plans with explicit acceptance criteria and "considered and not built" decisions; treat them as the review checklist for every commit on the branch.
- **Treat changed or deleted test expectations as a behavior change.** A refactor that edits an assertion to expect a weaker output (for example, changing signed amount assertions to assert an empty prefix) is not behavior-preserving. Compare each changed expectation with the plan requirement, and simplify around the required behavior instead of editing tests to accept the reduction.
- **Keep the signed/unsigned split explicit.** Display and accessibility use different contracts: rows render signed `formatSignedTransactionAmount` (expense uses the U+2212 minus, not a hyphen; income uses `+`; transfers stay unsigned and keep `A → B` cross-currency output), while `aria-label` strings and the inspector use unsigned `formatTransactionAmount`. Expense rows also need their dedicated ink class rather than default text ink.
- **Check scope alongside behavior.** Unrelated dependency bumps, lockfile and `skills-lock.json` churn, and schema migrations do not belong in a follow-up pass for a feature subsystem. The transactions plan explicitly deferred a leading `amount_minor` index, so the schema stayed at its existing index set.

## Why This Matters

Plan requirements can be silently weakened while the test suite stays green, because implementation and tests are edited together. For this branch, expenses lost both their minus sign and expense ink in the UI while every unit test passed; only a spec diff against the plan exposed it. Rewritten assertions also erase the regression guard: the tests that should have caught the change were the ones changed to accept it. Unrelated dependency and migration churn enlarges the review surface and can contradict explicit decisions in the plan.

## When to Apply

- Reviewing or merging a follow-up commit, simplification pass, or agent run on a branch that has an approved plan.
- A diff changes expected values, removes assertions, renames or deletes helper functions, or drops CSS classes or tokens while refactoring.
- A branch pass touches files outside the plan's stated scope, such as manifests, lockfiles, or migrations.
- Running a spec or standards review of a completed feature branch before shipping.

## Examples

Regressed follow-up pass (tests were rewritten to match):

```ts
// lib/format.ts
const TRANSACTION_AMOUNT_PREFIX = { expense: "", income: "+" }
// Expense row lost its `text-expense` ink class.
// lib/format.test.ts asserted transactionAmountPrefix("expense") === "".
```

Restored contract (test expectations match the plan):

```ts
// lib/format.ts
const TRANSACTION_AMOUNT_PREFIX = { expense: "\u2212", income: "+" }
export function formatSignedTransactionAmount(tx, config) {
  return `${TRANSACTION_AMOUNT_PREFIX[tx.kind] ?? ""}${formatTransactionAmount(tx, config)}`
}
// lib/format.test.ts
assert.equal(formatSignedTransactionAmount(expense), "\u2212$45.00")
assert.equal(formatSignedTransactionAmount(income), "+$1,500.00")
assert.equal(formatSignedTransactionAmount(sameCurrencyTransfer), "$500.00")
```

## Related

- [Plan for transactions type filter and sort](../../plans/2026-12-23-1148-feat-transactions-type-filter-sort-plan.md)
- [Keep the same color roles in light and dark mode](../design-patterns/shared-light-dark-color-roles.md) — defines the semantic token vocabulary used by the signed amount ink
- [Popover reopens unexpectedly after disabled prop resets to false](../ui-bugs/popover-open-state-reopens-after-disabled-toggle.md) — another refactor-introduced silent behavior change
